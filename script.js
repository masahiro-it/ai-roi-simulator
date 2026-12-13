(() => {
  "use strict";

  /**
   * 業務別プリセット定義
   * 項目を追加する場合は、この配列にオブジェクトを追加するだけでボタンが自動生成される
   */
  const PRESETS = [
    {
      id: "standard",
      label: "標準（初期値）",
      values: {
        targetUsers: 5,
        hoursSavedPerPerson: 8,
        hourlyLaborCost: 3000,
        initialCost: 100000,
        monthlyCostPerPerson: 3000,
      },
    },
    {
      id: "minutes-summary",
      label: "議事録・要約の自動化",
      values: {
        targetUsers: 10,
        hoursSavedPerPerson: 4,
        hourlyLaborCost: 3000,
        initialCost: 50000,
        monthlyCostPerPerson: 3000,
      },
    },
    {
      id: "inquiry-support",
      label: "問い合わせ一次対応",
      values: {
        targetUsers: 3,
        hoursSavedPerPerson: 15,
        hourlyLaborCost: 2500,
        initialCost: 200000,
        monthlyCostPerPerson: 5000,
      },
    },
    {
      id: "sales-proposal",
      label: "営業資料・提案書作成",
      values: {
        targetUsers: 5,
        hoursSavedPerPerson: 10,
        hourlyLaborCost: 3500,
        initialCost: 150000,
        monthlyCostPerPerson: 3000,
      },
    },
  ];

  /**
   * 入力値を0以上の安全な数値に正規化する
   * 空欄、数値以外の文字、マイナス値、NaN、Infinity は 0 として扱う
   * @param {string|number|null|undefined} rawValue
   * @param {boolean} isInteger 整数項目かどうか
   * @returns {number}
   */
  function sanitizeNumber(rawValue, isInteger) {
    if (rawValue === null || rawValue === undefined) {
      return 0;
    }

    const trimmed = String(rawValue).trim();
    if (trimmed === "") {
      return 0;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return 0;
    }

    return isInteger ? Math.floor(parsed) : parsed;
  }

  /**
   * 正の割り算結果を小数第1位で正確に切り上げる
   * @param {number} numerator
   * @param {number} denominator
   * @returns {number}
   */
  function ceilToOneDecimal(numerator, denominator) {
    const scaled = numerator * 10;
    if (
      Number.isSafeInteger(numerator) &&
      Number.isSafeInteger(denominator) &&
      Number.isSafeInteger(scaled + denominator - 1)
    ) {
      return Math.floor((scaled + denominator - 1) / denominator) / 10;
    }
    return Math.ceil((numerator / denominator) * 10 - 1e-12) / 10;
  }

  /**
   * 金額（円）を四捨五入した整数・3桁カンマ区切りでフォーマットする
   * @param {number} amount
   * @returns {string}
   */
  function formatYen(amount) {
    const rounded = Math.round(amount);
    const normalized = rounded === 0 ? 0 : rounded;
    return `${normalized.toLocaleString("ja-JP")}円`;
  }

  /**
   * 削減時間を小数第1位まで（整数の場合は整数表示）でフォーマットする
   * @param {number} hours
   * @returns {string}
   */
  function formatHours(hours) {
    const rounded = Math.round(hours * 10) / 10;
    const normalized = rounded === 0 ? 0 : rounded;
    if (Number.isInteger(normalized)) {
      return `${normalized.toLocaleString("ja-JP")}時間`;
    }
    return `${normalized.toLocaleString("ja-JP", {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })}時間`;
  }

  const SVG_NS = "http://www.w3.org/2000/svg";

  /**
   * 金額をグラフY軸向けに簡潔な日本語単位（円・万円・億円）へフォーマットする
   * @param {number} amount
   * @returns {string}
   */
  function formatCompactYen(amount) {
    const normalized = amount === 0 ? 0 : amount;
    const abs = Math.abs(normalized);

    if (abs === 0) {
      return "0円";
    }
    if (abs >= 100000000) {
      const oku = Math.round((normalized / 100000000) * 10) / 10;
      const text = Number.isInteger(oku)
        ? oku.toLocaleString("ja-JP")
        : oku.toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      return `${text}億円`;
    }
    if (abs >= 10000) {
      const man = Math.round((normalized / 10000) * 10) / 10;
      const text = Number.isInteger(man)
        ? man.toLocaleString("ja-JP")
        : man.toLocaleString("ja-JP", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
      return `${text}万円`;
    }
    return `${Math.round(normalized).toLocaleString("ja-JP")}円`;
  }

  /**
   * 0ヶ月目（導入時）〜12ヶ月目の累計収支配列を生成する
   * 0ヶ月目 = -初期導入コスト
   * nヶ月目 = (月間純効果 × n) - 初期導入コスト
   * @param {number} initialCost
   * @param {number} monthlyNetBenefit
   * @returns {Array<{month: number, shortLabel: string, fullLabel: string, value: number}>}
   */
  function buildCumulativeSeries(initialCost, monthlyNetBenefit) {
    const series = [];
    for (let month = 0; month <= 12; month += 1) {
      const rawValue = month === 0 ? -initialCost : monthlyNetBenefit * month - initialCost;
      const value = rawValue === 0 ? 0 : rawValue;
      series.push({
        month,
        shortLabel: month === 0 ? "導入" : String(month),
        fullLabel: month === 0 ? "導入時（0ヶ月目）" : `${month}ヶ月目`,
        value,
      });
    }
    return series;
  }

  /**
   * グラフのY軸スケール（最小値・最大値・目盛り配列）を安全に算出する
   * 全月0円や全月マイナスでも 0除算・NaN・枠外はみ出しを防ぐ
   * @param {number[]} values
   * @returns {{yMin: number, yMax: number, ticks: number[]}}
   */
  function computeYAxisDomain(values) {
    const rawMax = Math.max(0, ...values);
    const rawMin = Math.min(0, ...values);

    // 全月 0円 の場合は 0円を中央に置いた対称スケールを使用
    if (rawMax === 0 && rawMin === 0) {
      return {
        yMin: -100000,
        yMax: 100000,
        ticks: [-100000, -50000, 0, 50000, 100000],
      };
    }

    const span = rawMax - rawMin;
    const roughStep = span / 5;
    const magnitude = Math.pow(10, Math.floor(Math.log10(roughStep)));
    const normalized = roughStep / magnitude;

    let niceNormalized;
    if (normalized <= 1) {
      niceNormalized = 1;
    } else if (normalized <= 2) {
      niceNormalized = 2;
    } else if (normalized <= 2.5) {
      niceNormalized = 2.5;
    } else if (normalized <= 5) {
      niceNormalized = 5;
    } else {
      niceNormalized = 10;
    }

    const step = Math.max(1, niceNormalized * magnitude);
    const yMax = rawMax === 0 ? 0 : Math.ceil(rawMax / step) * step;
    const yMin = rawMin === 0 ? 0 : Math.floor(rawMin / step) * step;

    const minIndex = Math.round(yMin / step);
    const maxIndex = Math.round(yMax / step);
    const ticks = [];
    for (let i = minIndex; i <= maxIndex; i += 1) {
      const tickValue = i * step;
      ticks.push(tickValue === 0 ? 0 : tickValue);
    }

    return { yMin, yMax, ticks };
  }

  /**
   * すべてのROI指標を計算する純粋関数
   * @param {object} rawInputs
   * @returns {object}
   */
  function calculateRoi(rawInputs) {
    const targetUsers = sanitizeNumber(rawInputs.targetUsers, true);
    const hoursSavedPerPerson = sanitizeNumber(rawInputs.hoursSavedPerPerson, false);
    const hourlyLaborCost = sanitizeNumber(rawInputs.hourlyLaborCost, true);
    const initialCost = sanitizeNumber(rawInputs.initialCost, true);
    const monthlyCostPerPerson = sanitizeNumber(rawInputs.monthlyCostPerPerson, true);

    // 1. 月間削減時間（合計）
    const totalSavedHours = targetUsers * hoursSavedPerPerson;

    // 2. 月間コスト削減効果
    const monthlySavings = Math.round(totalSavedHours * hourlyLaborCost);

    // 3. 月額ランニングコスト（合計）
    const monthlyRunningCost = Math.round(targetUsers * monthlyCostPerPerson);

    // 4. 月間純効果（手残り）
    const monthlyNetBenefit = monthlySavings - monthlyRunningCost;

    // 5. 1年目 純利益（初期費込み）
    const firstYearNetProfit = monthlyNetBenefit * 12 - initialCost;

    // 6. 投資回収期間
    let paybackText;
    let paybackState;
    let paybackCompact = false;

    if (monthlyNetBenefit <= 0) {
      paybackText = "回収不可（効果見直しが必要）";
      paybackState = "warning";
      paybackCompact = true;
    } else if (initialCost === 0) {
      paybackText = "初月から黒字";
      paybackState = "positive";
    } else {
      const paybackMonths = ceilToOneDecimal(initialCost, monthlyNetBenefit);
      paybackText = `${paybackMonths.toLocaleString("ja-JP", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })}ヶ月`;
      paybackState = "neutral";
    }

    // 7. 1年目 ROI（投資対効果）
    const annualTotalInvestment = initialCost + monthlyRunningCost * 12;
    let roiText;
    let roiState;

    if (annualTotalInvestment === 0) {
      roiText = "—";
      roiState = "neutral";
    } else {
      const rawRoi = (firstYearNetProfit / annualTotalInvestment) * 100;
      const roundedRoi = Math.round(rawRoi * 10) / 10;
      const normalizedRoi = roundedRoi === 0 ? 0 : roundedRoi;
      roiText = `${normalizedRoi.toLocaleString("ja-JP", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })}%`;

      if (normalizedRoi > 0) {
        roiState = "positive";
      } else if (normalizedRoi < 0) {
        roiState = "warning";
      } else {
        roiState = "neutral";
      }
    }

    const cumulativeSeries = buildCumulativeSeries(initialCost, monthlyNetBenefit);

    return {
      sanitizedInputs: {
        targetUsers,
        hoursSavedPerPerson,
        hourlyLaborCost,
        initialCost,
        monthlyCostPerPerson,
      },
      totalSavedHoursText: formatHours(totalSavedHours),
      monthlySavingsText: formatYen(monthlySavings),
      monthlyRunningCostText: formatYen(monthlyRunningCost),
      monthlyNetBenefit,
      monthlyNetBenefitText: formatYen(monthlyNetBenefit),
      firstYearNetProfit,
      firstYearNetProfitText: formatYen(firstYearNetProfit),
      paybackText,
      paybackState,
      paybackCompact,
      roiText,
      roiState,
      cumulativeSeries,
    };
  }

  /**
   * 入力条件と試算結果をメール・提案書向けの箇条書きテキストに整形する
   * @param {object} result calculateRoi の返り値
   * @param {object|null} activePreset 選択中のプリセット（未選択なら null）
   * @returns {string}
   */
  function buildCopySummaryText(result, activePreset) {
    const {
      targetUsers,
      hoursSavedPerPerson,
      hourlyLaborCost,
      initialCost,
      monthlyCostPerPerson,
    } = result.sanitizedInputs;

    const titleLine = activePreset
      ? `【AI導入 ROI 試算結果｜${activePreset.label}】`
      : "【AI導入 ROI 試算結果】";

    const formattedHoursPerPerson = hoursSavedPerPerson.toLocaleString("ja-JP", {
      maximumFractionDigits: 4,
    });

    const lines = [
      titleLine,
      "",
      "■ 前提条件",
      `・対象人数：${targetUsers.toLocaleString("ja-JP")}人`,
      `・1人あたり月間削減時間：${formattedHoursPerPerson}時間/月`,
      `・想定人件費単価：${hourlyLaborCost.toLocaleString("ja-JP")}円/時間`,
      `・初期導入コスト：${initialCost.toLocaleString("ja-JP")}円`,
      `・1人あたり月額コスト：${monthlyCostPerPerson.toLocaleString("ja-JP")}円/人・月`,
      "",
      "■ 試算結果",
      `・月間削減時間（合計）：${result.totalSavedHoursText}`,
      `・月間コスト削減効果：${result.monthlySavingsText}`,
      `・月額ランニングコスト（合計）：${result.monthlyRunningCostText}`,
      `・月間純効果（手残り）：${result.monthlyNetBenefitText}`,
      `・1年目 純利益（初期費込み）：${result.firstYearNetProfitText}`,
      `・投資回収期間：${result.paybackText}`,
      `・1年目 ROI（投資対効果）：${result.roiText}`,
    ];

    return lines.join("\n");
  }

  /**
   * テキストをクリップボードへコピーする（Clipboard API + textarea フォールバック）
   * @param {string} text
   * @returns {Promise<boolean>}
   */
  async function copyTextToClipboard(text) {
    if (
      typeof navigator !== "undefined" &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === "function"
    ) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_err) {
        // file:// 直接起動や権限制限などで失敗した場合はフォールバックへ進む
      }
    }

    if (typeof document === "undefined" || !document.body) {
      return false;
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.left = "-9999px";
    textarea.style.opacity = "0";

    const previousFocus = document.activeElement;
    document.body.appendChild(textarea);

    let copied = false;
    try {
      textarea.focus();
      textarea.select();
      if (typeof textarea.setSelectionRange === "function") {
        textarea.setSelectionRange(0, text.length);
      }
      copied =
        typeof document.execCommand === "function" &&
        Boolean(document.execCommand("copy"));
    } catch (_err) {
      copied = false;
    } finally {
      if (textarea.parentNode) {
        textarea.parentNode.removeChild(textarea);
      }
      if (previousFocus && typeof previousFocus.focus === "function") {
        try {
          previousFocus.focus();
        } catch (_err) {
          // ignore focus restore error
        }
      }
    }

    return copied;
  }

  /**
   * 要素のセマンティック状態クラス（is-positive / is-warning）を適用する
   * @param {HTMLElement} element
   * @param {"positive"|"warning"|"neutral"} state
   */
  function applyStateClass(element, state) {
    element.classList.remove("is-positive", "is-warning");
    if (state === "positive") {
      element.classList.add("is-positive");
    } else if (state === "warning") {
      element.classList.add("is-warning");
    }
  }

  /**
   * SVG要素を作成するヘルパー
   * @param {string} tag
   * @param {Record<string, string|number>} attrs
   * @returns {SVGElement}
   */
  function createSvgElement(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([key, value]) => {
      el.setAttribute(key, String(value));
    });
    return el;
  }

  function initSimulator() {
    const form = document.getElementById("roi-form");
    const presetList = document.getElementById("preset-list");
    const chartStage = document.getElementById("chart-stage");
    const chartSvg = document.getElementById("cumulative-chart");
    const chartTooltip = document.getElementById("chart-tooltip");
    const chartTooltipMonth = document.getElementById("chart-tooltip-month");
    const chartTooltipValue = document.getElementById("chart-tooltip-value");
    const chartSummary = document.getElementById("chart-active-summary");
    const copyButton = document.getElementById("copy-result-button");
    const copyButtonLabel = document.getElementById("copy-button-label");
    const copyStatus = document.getElementById("copy-status");
    const COPY_DEFAULT_LABEL = "試算結果をコピー";
    const COPY_SUCCESS_LABEL = "コピーしました！";
    const COPY_FEEDBACK_MS = 2000;
    const inputs = {
      targetUsers: document.getElementById("target-users"),
      hoursSavedPerPerson: document.getElementById("hours-saved-per-person"),
      hourlyLaborCost: document.getElementById("hourly-labor-cost"),
      initialCost: document.getElementById("initial-cost"),
      monthlyCostPerPerson: document.getElementById("monthly-cost-per-person"),
    };

    const outputs = {
      totalSavedHours: document.getElementById("output-total-saved-hours"),
      monthlySavings: document.getElementById("output-monthly-savings"),
      monthlyRunningCost: document.getElementById("output-monthly-running-cost"),
      monthlyNetBenefit: document.getElementById("output-monthly-net-benefit"),
      firstYearNetProfit: document.getElementById("output-first-year-profit"),
      paybackPeriod: document.getElementById("output-payback-period"),
      firstYearRoi: document.getElementById("output-first-year-roi"),
    };

    const containers = {
      firstYearProfitCard: document.getElementById("card-first-year-profit"),
      paybackCard: document.getElementById("card-payback-period"),
      roiCard: document.getElementById("card-first-year-roi"),
      monthlyNetBenefitRow: document.getElementById("row-monthly-net-benefit"),
    };

    let currentSeries = [];
    let pinnedMonthIndex = null;
    let activeColumnElements = [];

    function updateChartSummary(point) {
      if (!chartSummary) {
        return;
      }
      if (point) {
        const statusText =
          point.value > 0 ? "黒字" : point.value < 0 ? "回収前" : "損益分岐";
        chartSummary.textContent = `${point.fullLabel}の累計収支：${formatYen(point.value)}（${statusText}）`;
        return;
      }
      const lastPoint = currentSeries[currentSeries.length - 1];
      if (lastPoint) {
        chartSummary.textContent = `12ヶ月目（1年目終了時点）の累計収支：${formatYen(lastPoint.value)} ／ 各月の棒にカーソルを合わせるかタップで詳細表示`;
      }
    }

    function hideChartTooltip() {
      activeColumnElements.forEach((col) => col.classList.remove("is-active"));
      if (chartTooltip) {
        chartTooltip.hidden = true;
      }
      updateChartSummary(null);
    }

    function showChartTooltip(index, centerXPercent) {
      const point = currentSeries[index];
      if (!point || !chartTooltip || !chartTooltipMonth || !chartTooltipValue) {
        return;
      }

      activeColumnElements.forEach((col, colIdx) => {
        col.classList.toggle("is-active", colIdx === index);
      });

      chartTooltipMonth.textContent = point.fullLabel;
      chartTooltipValue.textContent = formatYen(point.value);

      const valueState =
        point.value > 0 ? "positive" : point.value < 0 ? "warning" : "neutral";
      applyStateClass(chartTooltipValue, valueState);

      chartTooltip.hidden = false;

      if (chartStage && chartStage.clientWidth > 0) {
        const stageWidth = chartStage.clientWidth;
        const tooltipWidth = chartTooltip.offsetWidth || 150;
        const rawLeft = (centerXPercent / 100) * stageWidth;
        const minLeft = tooltipWidth / 2 + 8;
        const maxLeft = Math.max(minLeft, stageWidth - tooltipWidth / 2 - 8);
        const clampedLeft = Math.min(maxLeft, Math.max(minLeft, rawLeft));
        chartTooltip.style.left = `${clampedLeft}px`;
      } else {
        const clampedPercent = Math.min(82, Math.max(18, centerXPercent));
        chartTooltip.style.left = `${clampedPercent}%`;
      }

      updateChartSummary(point);
    }

    function renderCumulativeChart(series) {
      currentSeries = series;
      if (!chartSvg) {
        return;
      }

      const viewWidth = 600;
      const viewHeight = 300;
      const padding = { top: 24, right: 16, bottom: 44, left: 76 };
      const plotWidth = viewWidth - padding.left - padding.right;
      const plotHeight = viewHeight - padding.top - padding.bottom;

      const values = series.map((item) => item.value);
      const { yMin, yMax, ticks } = computeYAxisDomain(values);
      const span = yMax - yMin;

      const valueToY = (val) => {
        const ratio = (yMax - val) / span;
        return padding.top + ratio * plotHeight;
      };

      const zeroY = valueToY(0);
      const colWidth = plotWidth / series.length;
      const barWidth = Math.max(12, Math.round(colWidth * 0.56));

      chartSvg.textContent = "";
      activeColumnElements = [];

      const desc = createSvgElement("desc", { id: "chart-svg-desc" });
      desc.textContent = `導入時（0ヶ月目）${formatYen(series[0].value)}から12ヶ月目${formatYen(series[12].value)}までの累計収支推移グラフ`;
      chartSvg.appendChild(desc);

      // グリッド線・Y軸ラベル
      const gridGroup = createSvgElement("g", { class: "chart-grid-group" });
      ticks.forEach((tickValue) => {
        const y = valueToY(tickValue);
        const isZero = tickValue === 0;

        if (!isZero) {
          gridGroup.appendChild(
            createSvgElement("line", {
              x1: padding.left,
              y1: y,
              x2: padding.left + plotWidth,
              y2: y,
              class: "chart-grid-line",
            })
          );
        }

        const label = createSvgElement("text", {
          x: padding.left - 10,
          y: y + 4,
          "text-anchor": "end",
          class: isZero ? "chart-axis-label chart-axis-label--zero" : "chart-axis-label",
        });
        label.textContent = formatCompactYen(tickValue);
        gridGroup.appendChild(label);
      });
      chartSvg.appendChild(gridGroup);

      // 各月の棒と操作エリア
      const barsGroup = createSvgElement("g", { class: "chart-bars-group" });
      const columnCenters = [];

      series.forEach((point, index) => {
        const colX = padding.left + colWidth * index;
        const centerX = colX + colWidth / 2;
        const centerXPercent = (centerX / viewWidth) * 100;
        columnCenters.push(centerXPercent);

        const colGroup = createSvgElement("g", {
          class: "chart-column",
          "data-month": point.month,
        });

        colGroup.appendChild(
          createSvgElement("rect", {
            x: colX + 2,
            y: padding.top,
            width: Math.max(1, colWidth - 4),
            height: plotHeight,
            rx: 4,
            class: "chart-col-bg",
          })
        );

        const valY = valueToY(point.value);
        const barX = centerX - barWidth / 2;

        if (point.value > 0) {
          const rawHeight = zeroY - valY;
          const height = Math.min(zeroY - padding.top, Math.max(2, rawHeight));
          const y = zeroY - height;
          colGroup.appendChild(
            createSvgElement("rect", {
              x: barX,
              y,
              width: barWidth,
              height,
              rx: 2,
              class: "chart-bar chart-bar--positive",
            })
          );
        } else if (point.value < 0) {
          const rawHeight = valY - zeroY;
          const maxHeight = padding.top + plotHeight - zeroY;
          const height = Math.min(maxHeight, Math.max(2, rawHeight));
          colGroup.appendChild(
            createSvgElement("rect", {
              x: barX,
              y: zeroY,
              width: barWidth,
              height,
              rx: 2,
              class: "chart-bar chart-bar--negative",
            })
          );
        } else {
          colGroup.appendChild(
            createSvgElement("rect", {
              x: barX,
              y: zeroY - 1.5,
              width: barWidth,
              height: 3,
              rx: 1.5,
              class: "chart-bar chart-bar--zero",
            })
          );
        }

        // X軸ラベル
        const xLabel = createSvgElement("text", {
          x: centerX,
          y: padding.top + plotHeight + 19,
          "text-anchor": "middle",
          class: "chart-axis-label",
        });
        xLabel.textContent = point.shortLabel;
        colGroup.appendChild(xLabel);

        // ヒット領域（ホバー・タップ・キーボードフォーカス対応）
        const hitArea = createSvgElement("rect", {
          x: colX,
          y: padding.top,
          width: colWidth,
          height: plotHeight + 24,
          class: "chart-hit-area",
          tabindex: "0",
          role: "button",
          "aria-label": `${point.fullLabel}の累計収支 ${formatYen(point.value)}`,
        });

        hitArea.addEventListener("mouseenter", () => {
          showChartTooltip(index, centerXPercent);
        });
        hitArea.addEventListener("focus", () => {
          showChartTooltip(index, centerXPercent);
        });
        hitArea.addEventListener("mouseleave", () => {
          if (pinnedMonthIndex !== null) {
            showChartTooltip(pinnedMonthIndex, columnCenters[pinnedMonthIndex]);
          } else {
            hideChartTooltip();
          }
        });
        hitArea.addEventListener("blur", () => {
          if (pinnedMonthIndex !== null) {
            showChartTooltip(pinnedMonthIndex, columnCenters[pinnedMonthIndex]);
          } else {
            hideChartTooltip();
          }
        });
        hitArea.addEventListener("click", (event) => {
          event.stopPropagation();
          if (pinnedMonthIndex === index) {
            pinnedMonthIndex = null;
            hideChartTooltip();
          } else {
            pinnedMonthIndex = index;
            showChartTooltip(index, centerXPercent);
          }
        });

        colGroup.appendChild(hitArea);
        barsGroup.appendChild(colGroup);
        activeColumnElements.push(colGroup);
      });

      chartSvg.appendChild(barsGroup);

      // 0円基準線をバーの上から軽く重ねて視認性を確保
      chartSvg.appendChild(
        createSvgElement("line", {
          x1: padding.left,
          y1: zeroY,
          x2: padding.left + plotWidth,
          y2: zeroY,
          class: "chart-zero-line",
        })
      );

      // X軸単位ラベル
      const xAxisUnit = createSvgElement("text", {
        x: padding.left + plotWidth / 2,
        y: viewHeight - 6,
        "text-anchor": "middle",
        class: "chart-axis-unit",
      });
      xAxisUnit.textContent = "経過月数（導入＝0ヶ月目 〜 12ヶ月目）";
      chartSvg.appendChild(xAxisUnit);

      if (pinnedMonthIndex !== null && pinnedMonthIndex < series.length) {
        showChartTooltip(pinnedMonthIndex, columnCenters[pinnedMonthIndex]);
      } else {
        hideChartTooltip();
      }
    }

    let latestResult = null;
    let activePresetId = null;
    let copyFeedbackTimer = null;

    function update() {
      const result = calculateRoi({
        targetUsers: inputs.targetUsers.value,
        hoursSavedPerPerson: inputs.hoursSavedPerPerson.value,
        hourlyLaborCost: inputs.hourlyLaborCost.value,
        initialCost: inputs.initialCost.value,
        monthlyCostPerPerson: inputs.monthlyCostPerPerson.value,
      });

      latestResult = result;

      outputs.totalSavedHours.textContent = result.totalSavedHoursText;
      outputs.monthlySavings.textContent = result.monthlySavingsText;
      outputs.monthlyRunningCost.textContent = result.monthlyRunningCostText;
      outputs.monthlyNetBenefit.textContent = result.monthlyNetBenefitText;
      outputs.firstYearNetProfit.textContent = result.firstYearNetProfitText;
      outputs.paybackPeriod.textContent = result.paybackText;
      outputs.firstYearRoi.textContent = result.roiText;

      outputs.paybackPeriod.classList.toggle("is-compact-text", result.paybackCompact);

      const profitState =
        result.firstYearNetProfit > 0
          ? "positive"
          : result.firstYearNetProfit < 0
            ? "warning"
            : "neutral";
      applyStateClass(containers.firstYearProfitCard, profitState);

      applyStateClass(containers.paybackCard, result.paybackState);
      applyStateClass(containers.roiCard, result.roiState);

      const netBenefitState =
        result.monthlyNetBenefit > 0
          ? "positive"
          : result.monthlyNetBenefit < 0
            ? "warning"
            : "neutral";
      applyStateClass(containers.monthlyNetBenefitRow, netBenefitState);

      renderCumulativeChart(result.cumulativeSeries);
    }

    const presetButtons = new Map();

    /**
     * 選択中プリセットのアクティブ状態を更新する（null で全解除）
     * @param {string|null} activeId
     */
    function setActivePreset(activeId) {
      activePresetId = activeId;
      presetButtons.forEach((button, presetId) => {
        const isActive = presetId === activeId;
        button.classList.toggle("is-active", isActive);
        button.setAttribute("aria-pressed", String(isActive));
      });
    }

    /**
     * 指定プリセットの値を入力欄に反映し、再計算する
     * @param {object} preset
     */
    function applyPreset(preset) {
      Object.entries(preset.values).forEach(([key, value]) => {
        if (inputs[key]) {
          inputs[key].value = String(value);
        }
      });
      setActivePreset(preset.id);
      update();
    }

    /**
     * プリセット定義からボタンを動的生成する
     */
    function renderPresets() {
      if (!presetList) {
        return;
      }

      presetList.textContent = "";
      PRESETS.forEach((preset) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "preset-button";
        button.textContent = preset.label;
        button.dataset.presetId = preset.id;
        button.setAttribute("aria-pressed", "false");

        button.addEventListener("click", () => {
          applyPreset(preset);
        });

        presetButtons.set(preset.id, button);
        presetList.appendChild(button);
      });
    }

    function handleManualInput() {
      setActivePreset(null);
      update();
    }

    function resetCopyButtonFeedback() {
      if (!copyButton || !copyButtonLabel) {
        return;
      }
      copyButtonLabel.textContent = COPY_DEFAULT_LABEL;
      copyButton.classList.remove("is-copied", "is-error");
      if (copyStatus) {
        copyStatus.textContent = "";
        copyStatus.hidden = true;
      }
    }

    async function handleCopyResult() {
      if (!latestResult || !copyButton || !copyButtonLabel) {
        return;
      }

      const activePreset =
        activePresetId !== null
          ? PRESETS.find((preset) => preset.id === activePresetId) || null
          : null;
      const summaryText = buildCopySummaryText(latestResult, activePreset);
      const copied = await copyTextToClipboard(summaryText);

      if (copyFeedbackTimer !== null) {
        clearTimeout(copyFeedbackTimer);
      }

      if (copied) {
        copyButtonLabel.textContent = COPY_SUCCESS_LABEL;
        copyButton.classList.remove("is-error");
        copyButton.classList.add("is-copied");
        if (copyStatus) {
          copyStatus.textContent = "";
          copyStatus.hidden = true;
        }
      } else {
        copyButtonLabel.textContent = COPY_DEFAULT_LABEL;
        copyButton.classList.remove("is-copied");
        copyButton.classList.add("is-error");
        if (copyStatus) {
          copyStatus.textContent =
            "クリップボードへのコピーに失敗しました。ブラウザの権限設定をご確認ください。";
          copyStatus.hidden = false;
        }
      }

      copyFeedbackTimer = setTimeout(() => {
        copyFeedbackTimer = null;
        resetCopyButtonFeedback();
      }, COPY_FEEDBACK_MS);
    }

    if (copyButton) {
      copyButton.addEventListener("click", () => {
        handleCopyResult();
      });
    }

    document.addEventListener("click", (event) => {
      if (pinnedMonthIndex !== null && chartStage && !chartStage.contains(event.target)) {
        pinnedMonthIndex = null;
        hideChartTooltip();
      }
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();
    });

    Object.values(inputs).forEach((input) => {
      input.addEventListener("input", handleManualInput);
      input.addEventListener("change", handleManualInput);
    });

    renderPresets();
    if (PRESETS.length > 0) {
      applyPreset(PRESETS[0]);
    } else {
      update();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSimulator);
  } else {
    initSimulator();
  }
})();
