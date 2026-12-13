// Rule panel component showing all inference rules as trees

import React from "react";
import { Latex } from "./Latex";
import { useLanguage } from "../i18n";
import { panelRuleUiByRule, PanelRuleName } from "../ruleLabels";
import { ELIM_RULES, INTRO_RULES, QUANTIFIER_RULES } from "../rules";

interface RulePanelProps {
  onRuleClick: (rule: PanelRuleName) => void;
  disabled: boolean;
  className?: string;
  activeRule?: string;
  // Quantifier rules are only listed for first-order sequents.
  showQuantifierRules?: boolean;
}

interface RuleButtonProps {
  rule: PanelRuleName;
  onClick: (rule: PanelRuleName) => void;
  isActive?: boolean;
  condition?: string;
}

const RuleButton: React.FC<RuleButtonProps> = ({
  rule,
  onClick,
  isActive = false,
  condition,
}) => {
  const ruleUi = panelRuleUiByRule[rule];
  const imageWidthPct = ruleUi.widthPct;
  const imageSrc = ruleUi.imageSrc;
  const latexLabel = ruleUi.latexLabel;

  return (
    <button
      className={`flex ${condition ? "min-h-20" : "h-20"} w-full flex-col rounded-lg border p-0.5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${isActive ? "border-blue-500 text-blue-700 bg-blue-50 dark:border-slate-500 dark:text-slate-100 dark:bg-slate-700" : "border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-800 enabled:hover:border-blue-500 enabled:hover:text-blue-700 enabled:hover:bg-blue-50 dark:enabled:hover:border-slate-500 dark:enabled:hover:text-slate-100 dark:enabled:hover:bg-slate-700"}`}
      onClick={() => onClick(rule)}
    >
      <div className="font-semibold text-slate-900 dark:text-slate-100 mb-0 flex justify-center">
        <Latex math={latexLabel} />
      </div>
      {imageSrc && (
        <div className="flex-1 w-full flex items-center justify-center overflow-hidden">
          <img
            src={imageSrc}
            alt={rule}
            className="h-auto max-h-12 object-contain dark:invert"
            style={{ width: `${imageWidthPct}%`, maxWidth: "100%" }}
            loading="lazy"
          />
        </div>
      )}
      {condition && (
        <p className="w-full px-0.5 pb-0.5 text-center text-[0.65rem] leading-tight text-slate-600 dark:text-slate-300">
          {condition}
        </p>
      )}
    </button>
  );
};

export const RulePanel: React.FC<RulePanelProps> = ({
  onRuleClick,
  disabled,
  className = "",
  activeRule,
  showQuantifierRules = false,
}) => {
  const { t } = useLanguage();

  const sideConditions: Partial<Record<PanelRuleName, string>> = {
    "forall-intro": t.forallIntroCondition,
    "exists-elim": t.existsElimCondition,
  };

  const renderRuleGroup = (title: string, rules: readonly PanelRuleName[]) => (
    <div>
      <h4 className="mb-1.5 text-center text-xs font-semibold uppercase tracking-wide text-slate-700 dark:text-slate-200">
        {title}
      </h4>
      <div className="grid grid-cols-1 gap-1.5">
        {rules
          .filter((rule) => showQuantifierRules || !QUANTIFIER_RULES.includes(rule))
          .map((rule) => (
            <RuleButton
              key={rule}
              rule={rule}
              onClick={onRuleClick}
              isActive={activeRule === rule}
              condition={sideConditions[rule]}
            />
          ))}
      </div>
    </div>
  );

  return (
    <fieldset
      disabled={disabled}
      className={`min-w-0 bg-white dark:bg-slate-900 ${className}`}
    >
      <div className="grid grid-cols-2 gap-1.5">
        {renderRuleGroup(t.introductionRules, INTRO_RULES)}
        {renderRuleGroup(t.eliminationRules, ELIM_RULES)}
      </div>
    </fieldset>
  );
};
