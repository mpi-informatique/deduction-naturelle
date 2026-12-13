// Proof tree structure and logic with full sequents

import {
  Formula,
  findInstanceTerm,
  freeVariablesOf,
  isExcludedMiddleFormula,
} from "./formulas";
import {
  NotationRule,
  renderContextWithNotationLatex,
  renderFormulaWithNotationLatex,
  renderNotationDefinitionLatex,
} from "./notation";
import { RuleName } from "./rules";
import { Sequent } from "./sequent";
import { Term } from "./terms";

export interface DischargedAssumption {
  formula: Formula;
  label?: string;
}

export interface DischargedPair {
  left: Formula;
  right: Formula;
}

const exportedRuleLatexByRule: Record<RuleName, string> = {
  axiom: "\\mathrm{ax}",
  te: "\\mathrm{te}",
  "imp-intro": "\\rightarrow_i",
  "imp-elim": "\\rightarrow_e",
  "and-intro": "\\land_{i}",
  "and-elim-left": "\\land_{e}^{g}",
  "and-elim-right": "\\land_{e}^{d}",
  "or-intro-left": "\\lor_{i}^{g}",
  "or-intro-right": "\\lor_{i}^{d}",
  "or-elim": "\\lor_{e}",
  "neg-intro": "\\neg_{i}",
  "neg-elim": "\\neg_{e}",
  "bot-elim": "\\bot_{e}",
  raa: "\\mathrm{raa}",
  "forall-intro": "\\forall_{i}",
  "forall-elim": "\\forall_{e}",
  "exists-intro": "\\exists_{i}",
  "exists-elim": "\\exists_{e}",
};

const renderContextLatex = (
  context: Formula[],
  notationRule?: NotationRule | null,
): string => renderContextWithNotationLatex(context, notationRule);

const renderSequentLatex = (
  sequent: Sequent,
  notationRule?: NotationRule | null,
): string => {
  const contextLatex = renderContextLatex(sequent.context, notationRule);
  return contextLatex
    ? `${contextLatex} \\vdash ${renderFormulaWithNotationLatex(sequent.goal, notationRule)}`
    : `\\vdash ${renderFormulaWithNotationLatex(sequent.goal, notationRule)}`;
};

const renderRuleLabelLatex = (node: ProofNode): string => {
  if (!node.rule) {
    return "";
  }

  const ruleLatex = exportedRuleLatexByRule[node.rule] ?? `\\mathrm{${node.rule}}`;
  return `[$${ruleLatex}$]`;
};

const renderInferenceCommand = (premiseCount: number): string =>
  `\\infer${premiseCount}`;

const renderProofNodeLatex = (
  node: ProofNode,
  notationRule?: NotationRule | null,
): string[] => {
  if (node.premises.length > 3) {
    throw new Error(`Unsupported premise count: ${node.premises.length}`);
  }

  const lines = node.premises.flatMap((premise) =>
    premise ? renderProofNodeLatex(premise, notationRule) : ["\\infer0{?}"],
  );
  const sequentLatex = renderSequentLatex(node.sequent, notationRule);
  const ruleLabelLatex = renderRuleLabelLatex(node);
  const inferenceCommand = renderInferenceCommand(node.premises.length);

  lines.push(`${inferenceCommand}${ruleLabelLatex}{${sequentLatex}}`);
  return lines;
};

const buildProofDocumentLatex = (
  root: ProofNode,
  notationRule?: NotationRule | null,
): string => {
  const bodyLines = renderProofNodeLatex(root, notationRule);
  const notationDefinitionLatex = renderNotationDefinitionLatex(notationRule);

  return [
    "\\documentclass{standalone}",
    "\\usepackage[T1]{fontenc}",
    "\\usepackage[utf8]{inputenc}",
    "\\usepackage{ebproof}",
    "\\usepackage{amssymb}",
    "\\begin{document}",
    ...(notationDefinitionLatex
      ? ["\\[", notationDefinitionLatex, "\\]"]
      : []),
    "\\begin{prooftree}",
    ...bodyLines,
    "\\end{prooftree}",
    "\\end{document}",
  ].join("\n");
};

export class ProofNode {
  private static nextId = 1;

  public id: number;
  public rule: RuleName | null = null;
  // A null slot preserves the position of a deleted premise in the rule.
  public premises: (ProofNode | null)[] = [];
  public dischargedAssumption: DischargedAssumption | DischargedPair | null =
    null;
  public isComplete: boolean = false;

  constructor(public sequent: Sequent) {
    this.id = ProofNode.nextId++;
  }

  get isOpen(): boolean {
    return this.rule === null && !this.isComplete;
  }

  clone(): ProofNode {
    const node = new ProofNode(this.sequent.clone());
    node.id = this.id;
    node.rule = this.rule;
    node.premises = [];
    node.isComplete = this.isComplete;

    if (this.dischargedAssumption) {
      if ("left" in this.dischargedAssumption) {
        node.dischargedAssumption = {
          left: this.dischargedAssumption.left.clone(),
          right: this.dischargedAssumption.right.clone(),
        };
      } else {
        node.dischargedAssumption = {
          formula: this.dischargedAssumption.formula.clone(),
          label: this.dischargedAssumption.label,
        };
      }
    }

    return node;
  }

  toLatexDocument(notationRule?: NotationRule | null): string {
    return buildProofDocumentLatex(this, notationRule);
  }
}

export interface ProofResult {
  success: boolean;
  error?: string;
}

export type ProofMessageKey =
  | "noGoalSelected"
  | "goalMustBeFalsum"
  | "proofHypothesisNotInContext"
  | "proofHypothesisGoalMismatch"
  | "proofGoalNotImplication"
  | "proofSelectedNotImplication"
  | "proofImplicationConclusionMismatch"
  | "proofGoalNotConjunction"
  | "proofSelectedNotConjunction"
  | "proofConjunctionLeftMismatch"
  | "proofConjunctionRightMismatch"
  | "proofGoalNotDisjunction"
  | "proofSelectedNotDisjunction"
  | "proofGoalNotNegation"
  | "proofGoalNotExcludedMiddle"
  | "proofGoalNotUniversal"
  | "proofGoalNotExistential"
  | "proofSelectedNotUniversal"
  | "proofSelectedNotExistential"
  | "proofGoalNotInstance"
  | "proofVariableFreeInContext"
  | "proofVariableFreeInGoal"
  | "proofVariableFreeInQuantified";

type ProofMessages = Record<ProofMessageKey, string>;

const defaultProofMessages: ProofMessages = {
  noGoalSelected: "No goal selected",
  goalMustBeFalsum: "Goal must be \\bot (falsum)",
  proofHypothesisNotInContext: "Hypothesis not available in current context",
  proofHypothesisGoalMismatch: "Hypothesis does not match the goal",
  proofGoalNotImplication: "Goal is not an implication",
  proofSelectedNotImplication: "Selected formula is not an implication",
  proofImplicationConclusionMismatch:
    "Conclusion of implication does not match the goal",
  proofGoalNotConjunction: "Goal is not a conjunction",
  proofSelectedNotConjunction: "Selected formula is not a conjunction",
  proofConjunctionLeftMismatch:
    "Left side of conjunction does not match the goal",
  proofConjunctionRightMismatch:
    "Right side of conjunction does not match the goal",
  proofGoalNotDisjunction: "Goal is not a disjunction",
  proofSelectedNotDisjunction: "Selected formula is not a disjunction",
  proofGoalNotNegation: "Goal is not a negation",
  proofGoalNotExcludedMiddle:
    "Goal must be of the form A \\lor \\neg A or \\neg A \\lor A",
  proofGoalNotUniversal: "Goal is not a universal formula",
  proofGoalNotExistential: "Goal is not an existential formula",
  proofSelectedNotUniversal: "Selected formula is not a universal formula",
  proofSelectedNotExistential: "Selected formula is not an existential formula",
  proofGoalNotInstance: "Goal is not an instance of the universal formula",
  proofVariableFreeInContext: "The variable is free in the context",
  proofVariableFreeInGoal: "The variable is free in the goal",
  proofVariableFreeInQuantified:
    "The new variable is free in the quantified formula",
};

interface ProofState {
  root: ProofNode | null;
  selectedId: number | null;
}

export class ProofTree {
  public root: ProofNode | null;
  public selectedNode: ProofNode | null;
  private history: ProofState[] = [];
  private messages: ProofMessages;

  constructor(
    goal: Formula,
    hypotheses: Formula[] = [],
    messages?: Partial<ProofMessages>,
  ) {
    const sequent = new Sequent(hypotheses, goal);
    this.root = new ProofNode(sequent);
    this.selectedNode = this.root;
    this.messages = {
      ...defaultProofMessages,
      ...messages,
    };
  }

  private fail(key: ProofMessageKey): ProofResult {
    return { success: false, error: this.messages[key] };
  }

  saveState(): void {
    this.history.push({
      root: this.cloneTree(this.root),
      selectedId: this.selectedNode?.id ?? null,
    });
  }

  private cloneTree(node: ProofNode | null): ProofNode | null {
    if (!node) return null;
    const clone = node.clone();
    clone.premises = node.premises.map((p) => this.cloneTree(p));
    return clone;
  }

  undo(): boolean {
    if (this.history.length === 0) return false;
    const state = this.history.pop()!;
    this.root = state.root;
    this.selectedNode = state.selectedId === null ? null : this.findNodeById(this.root, state.selectedId);
    return true;
  }

  deleteSelectedBranch(): boolean {
    const node = this.selectedNode;
    if (!node || !this.root) return false;

    if (node === this.root) {
      this.saveState();
      this.root = null;
    } else {
      const parent = this.findParent(this.root, node);
      if (!parent) return false;

      this.saveState();
      parent.premises = parent.premises.map((premise) => premise === node ? null : premise);
    }
    this.selectedNode = this.findFirstOpenGoal();
    return true;
  }

  private findParent(node: ProofNode, child: ProofNode): ProofNode | null {
    if (node.premises.includes(child)) return node;
    for (const premise of node.premises) {
      if (!premise) continue;
      const parent = this.findParent(premise, child);
      if (parent) return parent;
    }
    return null;
  }

  findNodeById(node: ProofNode | null, id: number): ProofNode | null {
    if (!node) return null;
    if (node.id === id) return node;
    for (const premise of node.premises) {
      const found = this.findNodeById(premise, id);
      if (found) return found;
    }
    return null;
  }

  findFirstOpenGoal(): ProofNode | null {
    return this.findOpenGoalInNode(this.root);
  }

  private findOpenGoalInNode(node: ProofNode | null): ProofNode | null {
    if (!node) return null;
    if (node.isOpen) {
      return node;
    }
    for (const premise of node.premises) {
      const found = this.findOpenGoalInNode(premise);
      if (found) return found;
    }
    return null;
  }

  isComplete(): boolean {
    return this.isNodeComplete(this.root);
  }

  private isNodeComplete(node: ProofNode | null): boolean {
    if (!node || node.isOpen) return false;
    return node.premises.every((p) => this.isNodeComplete(p));
  }

  applyAxiom(hypothesis: Formula): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;
    const sequent = node.sequent;

    if (!sequent.hasInContext(hypothesis)) {
      return this.fail("proofHypothesisNotInContext");
    }

    if (!sequent.goal.equals(hypothesis)) {
      return this.fail("proofHypothesisGoalMismatch");
    }

    this.saveState();
    node.rule = "axiom";
    node.isComplete = true;
    this.selectedNode = this.findFirstOpenGoal();
    return { success: true };
  }

  applyImpIntro(): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;
    const goal = node.sequent.goal;

    if (goal.type !== "imp") {
      return this.fail("proofGoalNotImplication");
    }

    this.saveState();
    const antecedent = goal.left;
    const consequent = goal.right;
    const newSequent = node.sequent
      .addToContext(antecedent)
      .withGoal(consequent);

    const premise = new ProofNode(newSequent);
    node.rule = "imp-intro";
    node.premises = [premise];
    node.dischargedAssumption = { formula: antecedent };

    this.selectedNode = premise;
    return { success: true };
  }

  applyImpElim(impFormula: Formula): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;

    if (impFormula.type !== "imp") {
      return this.fail("proofSelectedNotImplication");
    }

    if (!impFormula.right.equals(node.sequent.goal)) {
      return this.fail("proofImplicationConclusionMismatch");
    }

    this.saveState();
    const premise1 = new ProofNode(node.sequent.withGoal(impFormula));
    const premise2 = new ProofNode(node.sequent.withGoal(impFormula.left));

    node.rule = "imp-elim";
    node.premises = [premise1, premise2];

    this.selectedNode = premise1;
    return { success: true };
  }

  applyAndIntro(): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;
    const goal = node.sequent.goal;

    if (goal.type !== "and") {
      return this.fail("proofGoalNotConjunction");
    }

    this.saveState();
    const premise1 = new ProofNode(node.sequent.withGoal(goal.left));
    const premise2 = new ProofNode(node.sequent.withGoal(goal.right));

    node.rule = "and-intro";
    node.premises = [premise1, premise2];

    this.selectedNode = premise1;
    return { success: true };
  }

  applyAndElimLeft(conjFormula: Formula): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;

    if (conjFormula.type !== "and") {
      return this.fail("proofSelectedNotConjunction");
    }

    if (!conjFormula.left.equals(node.sequent.goal)) {
      return this.fail("proofConjunctionLeftMismatch");
    }

    this.saveState();
    const premise = new ProofNode(node.sequent.withGoal(conjFormula));

    node.rule = "and-elim-left";
    node.premises = [premise];

    this.selectedNode = premise;
    return { success: true };
  }

  applyAndElimRight(conjFormula: Formula): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;

    if (conjFormula.type !== "and") {
      return this.fail("proofSelectedNotConjunction");
    }

    if (!conjFormula.right.equals(node.sequent.goal)) {
      return this.fail("proofConjunctionRightMismatch");
    }

    this.saveState();
    const premise = new ProofNode(node.sequent.withGoal(conjFormula));

    node.rule = "and-elim-right";
    node.premises = [premise];

    this.selectedNode = premise;
    return { success: true };
  }

  applyOrIntroLeft(): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;
    const goal = node.sequent.goal;

    if (goal.type !== "or") {
      return this.fail("proofGoalNotDisjunction");
    }

    this.saveState();
    const premise = new ProofNode(node.sequent.withGoal(goal.left));

    node.rule = "or-intro-left";
    node.premises = [premise];

    this.selectedNode = premise;
    return { success: true };
  }

  applyOrIntroRight(): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;
    const goal = node.sequent.goal;

    if (goal.type !== "or") {
      return this.fail("proofGoalNotDisjunction");
    }

    this.saveState();
    const premise = new ProofNode(node.sequent.withGoal(goal.right));

    node.rule = "or-intro-right";
    node.premises = [premise];

    this.selectedNode = premise;
    return { success: true };
  }

  applyOrElim(disjFormula: Formula): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;

    if (disjFormula.type !== "or") {
      return this.fail("proofSelectedNotDisjunction");
    }

    this.saveState();
    const left = disjFormula.left;
    const right = disjFormula.right;

    const premise1 = new ProofNode(node.sequent.withGoal(disjFormula));
    const premise2 = new ProofNode(node.sequent.addToContext(left));
    const premise3 = new ProofNode(node.sequent.addToContext(right));

    node.rule = "or-elim";
    node.premises = [premise1, premise2, premise3];
    node.dischargedAssumption = { left, right };

    this.selectedNode = premise1;
    return { success: true };
  }

  applyNegIntro(): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;
    const goal = node.sequent.goal;

    if (goal.type !== "neg") {
      return this.fail("proofGoalNotNegation");
    }

    this.saveState();
    const inner = goal.inner;
    const newSequent = node.sequent.addToContext(inner).withGoal(Formula.bot());

    const premise = new ProofNode(newSequent);
    node.rule = "neg-intro";
    node.premises = [premise];
    node.dischargedAssumption = { formula: inner };

    this.selectedNode = premise;
    return { success: true };
  }

  applyNegElim(formula: Formula): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;

    if (node.sequent.goal.type !== "bot") {
      return this.fail("goalMustBeFalsum");
    }

    this.saveState();
    const negFormula = Formula.neg(formula);

    const premise1 = new ProofNode(node.sequent.withGoal(formula));
    const premise2 = new ProofNode(node.sequent.withGoal(negFormula));

    node.rule = "neg-elim";
    node.premises = [premise1, premise2];

    this.selectedNode = premise1;
    return { success: true };
  }

  applyBotElim(): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;

    this.saveState();
    const premise = new ProofNode(node.sequent.withGoal(Formula.bot()));

    node.rule = "bot-elim";
    node.premises = [premise];

    this.selectedNode = premise;
    return { success: true };
  }

  applyTe(): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;

    if (!isExcludedMiddleFormula(node.sequent.goal)) {
      return this.fail("proofGoalNotExcludedMiddle");
    }

    this.saveState();
    node.rule = "te";
    node.isComplete = true;
    this.selectedNode = this.findFirstOpenGoal();
    return { success: true };
  }

  applyraa(): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;

    this.saveState();
    const negGoal = Formula.neg(node.sequent.goal);
    const newSequent = node.sequent
      .addToContext(negGoal)
      .withGoal(Formula.bot());

    const premise = new ProofNode(newSequent);
    node.rule = "raa";
    node.premises = [premise];
    node.dischargedAssumption = { formula: negGoal };

    this.selectedNode = premise;
    return { success: true };
  }

  /**
   * ∀i: from Γ ⊢ φ[y/x] deduce Γ ⊢ ∀x.φ, where the variable y (x by default)
   * is not free in Γ.
   */
  applyForallIntro(variable?: string): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;
    const goal = node.sequent.goal;

    if (goal.type !== "forall") {
      return this.fail("proofGoalNotUniversal");
    }

    const eigenvariable = variable ?? goal.variable;
    const renamed = eigenvariable !== goal.variable;

    // Renaming ∀x.φ into ∀y.φ[y/x] must not capture a free y.
    if (renamed && goal.hasFreeVariable(eigenvariable)) {
      return this.fail("proofVariableFreeInQuantified");
    }

    if (freeVariablesOf(node.sequent.context).has(eigenvariable)) {
      return this.fail("proofVariableFreeInContext");
    }

    this.saveState();
    const body = renamed
      ? goal.body.substituteVariable(goal.variable, Term.var(eigenvariable))
      : goal.body;
    const premise = new ProofNode(node.sequent.withGoal(body));

    node.rule = "forall-intro";
    node.premises = [premise];

    this.selectedNode = premise;
    return { success: true };
  }

  /**
   * ∀e: from Γ ⊢ ∀x.φ deduce Γ ⊢ φ[t/x]. The term t is found by matching the
   * goal against φ.
   */
  applyForallElim(universal: Formula): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;

    if (universal.type !== "forall") {
      return this.fail("proofSelectedNotUniversal");
    }

    if (!findInstanceTerm(universal, node.sequent.goal)) {
      return this.fail("proofGoalNotInstance");
    }

    this.saveState();
    const premise = new ProofNode(node.sequent.withGoal(universal));

    node.rule = "forall-elim";
    node.premises = [premise];

    this.selectedNode = premise;
    return { success: true };
  }

  /** ∃i: from Γ ⊢ φ[t/x] deduce Γ ⊢ ∃x.φ. */
  applyExistsIntro(term: Term): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;
    const goal = node.sequent.goal;

    if (goal.type !== "exists") {
      return this.fail("proofGoalNotExistential");
    }

    this.saveState();
    const instance = goal.body.substituteVariable(goal.variable, term);
    const premise = new ProofNode(node.sequent.withGoal(instance));

    node.rule = "exists-intro";
    node.premises = [premise];

    this.selectedNode = premise;
    return { success: true };
  }

  /**
   * ∃e: from Γ ⊢ ∃x.φ and Γ, φ ⊢ ψ deduce Γ ⊢ ψ, where x is free neither in
   * Γ nor in ψ. Another variable can be used by writing the formula ∃y.φ[y/x],
   * which is equal to ∃x.φ up to renaming.
   */
  applyExistsElim(existential: Formula): ProofResult {
    if (!this.selectedNode) return this.fail("noGoalSelected");

    const node = this.selectedNode;
    const { context, goal } = node.sequent;

    if (existential.type !== "exists") {
      return this.fail("proofSelectedNotExistential");
    }

    const variable = existential.variable;

    if (freeVariablesOf(context).has(variable)) {
      return this.fail("proofVariableFreeInContext");
    }

    if (goal.hasFreeVariable(variable)) {
      return this.fail("proofVariableFreeInGoal");
    }

    this.saveState();
    const witness = existential.body;
    const premise1 = new ProofNode(node.sequent.withGoal(existential));
    const premise2 = new ProofNode(node.sequent.addToContext(witness));

    node.rule = "exists-elim";
    node.premises = [premise1, premise2];
    node.dischargedAssumption = { formula: witness };

    this.selectedNode = premise1;
    return { success: true };
  }
}
