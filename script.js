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

    return {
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
    };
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

  function initSimulator() {
    const form = document.getElementById("roi-form");
    const presetList = document.getElementById("preset-list");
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

    function update() {
      const result = calculateRoi({
        targetUsers: inputs.targetUsers.value,
        hoursSavedPerPerson: inputs.hoursSavedPerPerson.value,
        hourlyLaborCost: inputs.hourlyLaborCost.value,
        initialCost: inputs.initialCost.value,
        monthlyCostPerPerson: inputs.monthlyCostPerPerson.value,
      });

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
    }

    const presetButtons = new Map();

    /**
     * 選択中プリセットのアクティブ状態を更新する（null で全解除）
     * @param {string|null} activeId
     */
    function setActivePreset(activeId) {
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
