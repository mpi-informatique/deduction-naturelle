import { FormulaType } from "./formulas";

const introRuleSet = [
  "axiom",
  "imp-intro",
  "and-intro",
  "or-intro-left",
  "or-intro-right",
  "neg-intro",
  "te",
  "forall-intro",
  "exists-intro",
] as const;

const elimRuleSet = [
  "bot-elim",
  "imp-elim",
  "and-elim-left",
  "and-elim-right",
  "or-elim",
  "neg-elim",
  "raa",
  "forall-elim",
  "exists-elim",
] as const;

export const RULE_NAMES = [...introRuleSet, ...elimRuleSet] as const;

export type RuleName = (typeof RULE_NAMES)[number];

export const INTRO_RULES = introRuleSet;

export const ELIM_RULES = elimRuleSet;

// Rules of first-order logic, only shown for first-order sequents.
export const QUANTIFIER_RULES: readonly RuleName[] = [
  "forall-intro",
  "exists-intro",
  "forall-elim",
  "exists-elim",
];

export const RULES_REQUIRING_FORMULA_INPUT = [
  "imp-elim",
  "and-elim-left",
  "and-elim-right",
  "or-elim",
  "neg-elim",
  "forall-intro",
  "forall-elim",
  "exists-intro",
  "exists-elim",
] as const;

export type ModalRuleName = (typeof RULES_REQUIRING_FORMULA_INPUT)[number];
const modalRuleSet = new Set<RuleName>(RULES_REQUIRING_FORMULA_INPUT);

export const isModalRuleName = (rule: RuleName): rule is ModalRuleName =>
  modalRuleSet.has(rule);

export type RuleOperator =
  | Extract<FormulaType, "imp" | "and" | "or" | "neg" | "forall" | "exists">
  | "bot"
  | "raa"
  | "te";
export const RULE_OPERATORS: readonly RuleOperator[] = [
  "imp",
  "and",
  "or",
  "neg",
  "bot",
  "raa",
  "te",
  "forall",
  "exists",
];
