import {
  Formula,
  freeVariablesOf,
  instantiateForPart,
  instantiateUniversal,
  isExcludedMiddleFormula,
  matchFormula,
} from "./formulas";
import { ProofNode } from "./proof";
import { RuleName } from "./rules";
import { Sequent } from "./sequent";
import { Term, freshVariable } from "./terms";

const DEFAULT_MAX_DEPTH = 18;
const DEFAULT_YIELD_AFTER_STEPS = 250;
// Terms tried as witnesses for ∃i.
const MAX_WITNESS_TERMS = 6;

class SolverAbortedError extends Error {
  constructor() {
    super("Proof search aborted");
    this.name = "SolverAbortedError";
  }
}

export interface ProofSearchProgress {
  expandedNodes: number;
  depth: number;
}

export interface ProofSearchOptions {
  maxDepth?: number;
  yieldAfterSteps?: number;
  signal?: AbortSignal;
  onProgress?: (progress: ProofSearchProgress) => void;
}

export interface ProofSearchResult {
  root: ProofNode | null;
  expandedNodes: number;
  depthReached: number;
  aborted: boolean;
}

const pause = async (): Promise<void> => {
  await new Promise<void>((resolve) => {
    globalThis.setTimeout(resolve, 0);
  });
};

const formulaKey = (formula: Formula): string => formula.toString();

const uniqueFormulas = (formulas: Formula[]): Formula[] => {
  const byKey = new Map<string, Formula>();
  formulas.forEach((formula) => {
    const key = formulaKey(formula);
    if (!byKey.has(key)) {
      byKey.set(key, formula);
    }
  });
  return [...byKey.values()];
};

const normalizeContext = (context: Formula[]): Formula[] =>
  uniqueFormulas(context).sort((left, right) =>
    formulaKey(left).localeCompare(formulaKey(right)),
  );

const sequentKey = (sequent: Sequent): string => {
  const context = normalizeContext(sequent.context)
    .map((formula) => formulaKey(formula))
    .join(",");

  return `${context}=>${formulaKey(sequent.goal)}`;
};

const cloneProofTree = (node: ProofNode): ProofNode => {
  const clone = node.clone();
  clone.premises = node.premises.map((premise) => premise && cloneProofTree(premise));
  return clone;
};

const makeLeaf = (sequent: Sequent, rule: "axiom" | "te"): ProofNode => {
  const node = new ProofNode(sequent.clone());
  node.rule = rule;
  node.isComplete = true;
  return node;
};

const makeNode = (
  sequent: Sequent,
  rule: Exclude<RuleName, "axiom" | "te">,
  premises: ProofNode[],
  discharged?: { formula: Formula },
): ProofNode => {
  const node = new ProofNode(sequent.clone());
  node.rule = rule;
  node.premises = premises;
  node.dischargedAssumption = discharged ?? null;
  return node;
};

const makeOrElimNode = (
  sequent: Sequent,
  disjunctionProof: ProofNode,
  leftBranch: ProofNode,
  rightBranch: ProofNode,
  left: Formula,
  right: Formula,
): ProofNode => {
  const node = makeNode(sequent, "or-elim", [
    disjunctionProof,
    leftBranch,
    rightBranch,
  ]);
  node.dischargedAssumption = { left, right };
  return node;
};

const buildFormulaPool = (goal: Formula, context: Formula[]): Formula[] =>
  normalizeContext([
    ...goal.subformulas(),
    ...context.flatMap((formula) => formula.subformulas()),
    Formula.bot(),
  ]);

const prioritizeFormulas = (candidates: Formula[], context: Formula[]): Formula[] => {
  const normalizedContext = normalizeContext(context);
  const inContext = new Set(normalizedContext.map((formula) => formulaKey(formula)));
  const negatedInContext = new Set(
    normalizedContext
      .filter((formula) => formula.type === "neg")
      .map((formula) => formulaKey(formula.inner)),
  );

  return [...candidates].sort((left, right) => {
    const leftKey = formulaKey(left);
    const rightKey = formulaKey(right);
    const leftScore = Number(inContext.has(leftKey)) * 2 + Number(negatedInContext.has(leftKey));
    const rightScore = Number(inContext.has(rightKey)) * 2 + Number(negatedInContext.has(rightKey));

    if (leftScore !== rightScore) {
      return rightScore - leftScore;
    }

    return leftKey.localeCompare(rightKey);
  });
};

class ProofSearcher {
  private readonly maxDepth: number;
  private readonly yieldAfterSteps: number;
  private readonly signal?: AbortSignal;
  private readonly onProgress?: (progress: ProofSearchProgress) => void;
  private readonly formulaPool: Formula[];
  private readonly isFirstOrder: boolean;
  private readonly cache = new Map<string, ProofNode | null>();
  private expandedNodes = 0;
  private sinceLastYield = 0;

  constructor(
    private readonly rootGoal: Formula,
    private readonly rootContext: Formula[],
    options: ProofSearchOptions,
  ) {
    this.maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
    this.yieldAfterSteps = options.yieldAfterSteps ?? DEFAULT_YIELD_AFTER_STEPS;
    this.signal = options.signal;
    this.onProgress = options.onProgress;
    this.formulaPool = buildFormulaPool(rootGoal, rootContext);
    this.isFirstOrder = [rootGoal, ...rootContext].some(
      (formula) => formula.isFirstOrder,
    );
  }

  async search(): Promise<ProofSearchResult> {
    const initialSequent = new Sequent(
      this.rootContext.map((formula) => formula.clone()),
      this.rootGoal.clone(),
    );

    try {
      for (let depth = 1; depth <= this.maxDepth; depth += 1) {
        this.cache.clear();
        const root = await this.prove(initialSequent, depth, new Set<string>(), depth);
        if (root) {
          return {
            root,
            expandedNodes: this.expandedNodes,
            depthReached: depth,
            aborted: false,
          };
        }
      }

      return {
        root: null,
        expandedNodes: this.expandedNodes,
        depthReached: this.maxDepth,
        aborted: false,
      };
    } catch (error) {
      if (error instanceof SolverAbortedError) {
        return {
          root: null,
          expandedNodes: this.expandedNodes,
          depthReached: this.maxDepth,
          aborted: true,
        };
      }

      throw error;
    }
  }

  private async step(depth: number): Promise<void> {
    if (this.signal?.aborted) {
      throw new SolverAbortedError();
    }

    this.expandedNodes += 1;
    this.sinceLastYield += 1;

    if (this.expandedNodes % 100 === 0) {
      this.onProgress?.({
        expandedNodes: this.expandedNodes,
        depth,
      });
    }

    if (this.sinceLastYield >= this.yieldAfterSteps) {
      this.sinceLastYield = 0;
      await pause();
    }
  }

  private async prove(
    sequent: Sequent,
    depth: number,
    trail: Set<string>,
    currentDepth: number,
  ): Promise<ProofNode | null> {
    await this.step(currentDepth);

    if (depth <= 0) {
      return null;
    }

    const canonicalKey = sequentKey(sequent);
    const cacheKey = `${depth}:${canonicalKey}`;

    if (this.cache.has(cacheKey)) {
      const cached = this.cache.get(cacheKey);
      return cached ? cloneProofTree(cached) : null;
    }

    if (trail.has(canonicalKey)) {
      return null;
    }

    trail.add(canonicalKey);

    try {
      const directProof = await this.tryDirectProofs(sequent, depth, trail, currentDepth);
      if (directProof) {
        this.cache.set(cacheKey, cloneProofTree(directProof));
        return directProof;
      }

      const eliminationProof = await this.tryEliminationProofs(
        sequent,
        depth,
        trail,
        currentDepth,
      );

      this.cache.set(cacheKey, eliminationProof ? cloneProofTree(eliminationProof) : null);
      return eliminationProof;
    } finally {
      trail.delete(canonicalKey);
    }
  }

  private async tryDirectProofs(
    sequent: Sequent,
    depth: number,
    trail: Set<string>,
    currentDepth: number,
  ): Promise<ProofNode | null> {
    if (sequent.hasInContext(sequent.goal)) {
      return makeLeaf(sequent, "axiom");
    }

    if (isExcludedMiddleFormula(sequent.goal)) {
      return makeLeaf(sequent, "te");
    }

    const goal = sequent.goal;
    const provePremise = (premise: Sequent) =>
      this.prove(premise, depth - 1, trail, currentDepth + 1);

    switch (goal.type) {
      case "imp": {
        const antecedent = goal.left;
        const premise = await provePremise(
          sequent.addToContext(antecedent).withGoal(goal.right),
        );
        if (!premise) {
          return null;
        }

        return makeNode(sequent, "imp-intro", [premise], {
          formula: antecedent.clone(),
        });
      }

      case "and": {
        const leftProof = await provePremise(sequent.withGoal(goal.left));
        if (!leftProof) {
          return null;
        }

        const rightProof = await provePremise(sequent.withGoal(goal.right));
        if (!rightProof) {
          return null;
        }

        return makeNode(sequent, "and-intro", [leftProof, rightProof]);
      }

      case "or": {
        const leftProof = await provePremise(sequent.withGoal(goal.left));
        if (leftProof) {
          return makeNode(sequent, "or-intro-left", [leftProof]);
        }

        const rightProof = await provePremise(sequent.withGoal(goal.right));
        if (rightProof) {
          return makeNode(sequent, "or-intro-right", [rightProof]);
        }

        return null;
      }

      case "neg": {
        const premise = await provePremise(
          sequent.addToContext(goal.inner).withGoal(Formula.bot()),
        );
        if (!premise) {
          return null;
        }

        return makeNode(sequent, "neg-intro", [premise], {
          formula: goal.inner.clone(),
        });
      }

      case "forall": {
        // Keep the bound variable unless it is free in the context.
        const eigenvariable = freshVariable(
          goal.variable,
          freeVariablesOf([...sequent.context, goal]),
        );
        const body =
          eigenvariable === goal.variable
            ? goal.body
            : goal.body.substituteVariable(goal.variable, Term.var(eigenvariable));
        const premise = await provePremise(sequent.withGoal(body));
        return premise ? makeNode(sequent, "forall-intro", [premise]) : null;
      }

      case "exists": {
        for (const witness of this.witnessTerms(sequent)) {
          const premise = await provePremise(
            sequent.withGoal(goal.body.substituteVariable(goal.variable, witness)),
          );
          if (premise) {
            return makeNode(sequent, "exists-intro", [premise]);
          }
        }
        return null;
      }

      default:
        return null;
    }
  }

  private async tryEliminationProofs(
    sequent: Sequent,
    depth: number,
    trail: Set<string>,
    currentDepth: number,
  ): Promise<ProofNode | null> {
    const provePremise = (premise: Sequent) =>
      this.prove(premise, depth - 1, trail, currentDepth + 1);
    const candidates = this.candidateFormulas(sequent);

    if (this.isFirstOrder) {
      for (const universal of this.universalCandidates(candidates, sequent.goal)) {
        const premise = await provePremise(sequent.withGoal(universal));
        if (premise) {
          return makeNode(sequent, "forall-elim", [premise]);
        }
      }
    }

    for (const implication of this.implicationCandidates(candidates, sequent.goal)) {
      const implicationProof = await provePremise(sequent.withGoal(implication));
      if (!implicationProof) {
        continue;
      }

      const antecedentProof = await provePremise(sequent.withGoal(implication.left));
      if (!antecedentProof) {
        continue;
      }

      return makeNode(sequent, "imp-elim", [implicationProof, antecedentProof]);
    }

    for (const conjunction of this.conjunctionCandidates(candidates, sequent.goal)) {
      const premise = await provePremise(sequent.withGoal(conjunction));
      if (!premise) {
        continue;
      }

      if (conjunction.left.equals(sequent.goal)) {
        return makeNode(sequent, "and-elim-left", [premise]);
      }

      return makeNode(sequent, "and-elim-right", [premise]);
    }

    const disjunctionCandidates = prioritizeFormulas(
      candidates.filter(
        (formula) => formula.type === "or" && !formula.equals(sequent.goal),
      ),
      sequent.context,
    );

    for (const disjunction of disjunctionCandidates) {
      const disjunctionProof = await provePremise(sequent.withGoal(disjunction));
      if (!disjunctionProof) {
        continue;
      }

      const leftBranch = await provePremise(sequent.addToContext(disjunction.left));
      if (!leftBranch) {
        continue;
      }

      const rightBranch = await provePremise(sequent.addToContext(disjunction.right));
      if (!rightBranch) {
        continue;
      }

      return makeOrElimNode(
        sequent,
        disjunctionProof,
        leftBranch,
        rightBranch,
        disjunction.left,
        disjunction.right,
      );
    }

    if (this.isFirstOrder) {
      const existsElimProof = await this.tryExistsElim(sequent, candidates, provePremise);
      if (existsElimProof) {
        return existsElimProof;
      }
    }

    if (sequent.goal.type === "bot") {
      const contradiction = await this.tryContradiction(sequent, candidates, provePremise);
      if (contradiction) {
        return contradiction;
      }
    } else {
      const bottomProof = await provePremise(sequent.withGoal(Formula.bot()));
      if (bottomProof) {
        return makeNode(sequent, "bot-elim", [bottomProof]);
      }

      const negatedGoal = Formula.neg(sequent.goal);
      const raaPremise = await provePremise(
        sequent.addToContext(negatedGoal).withGoal(Formula.bot()),
      );

      if (raaPremise) {
        return makeNode(sequent, "raa", [raaPremise], {
          formula: negatedGoal.clone(),
        });
      }
    }

    return null;
  }

  private async tryContradiction(
    sequent: Sequent,
    candidates: Formula[],
    provePremise: (premise: Sequent) => Promise<ProofNode | null>,
  ): Promise<ProofNode | null> {
    for (const candidate of prioritizeFormulas(candidates, sequent.context)) {
      const positiveProof = await provePremise(sequent.withGoal(candidate));
      if (!positiveProof) {
        continue;
      }

      const negativeProof = await provePremise(sequent.withGoal(Formula.neg(candidate)));
      if (!negativeProof) {
        continue;
      }

      return makeNode(sequent, "neg-elim", [positiveProof, negativeProof]);
    }

    return null;
  }

  private async tryExistsElim(
    sequent: Sequent,
    candidates: Formula[],
    provePremise: (premise: Sequent) => Promise<ProofNode | null>,
  ): Promise<ProofNode | null> {
    const existentials = prioritizeFormulas(
      candidates.filter((formula) => formula.type === "exists"),
      sequent.context,
    );

    for (const existential of existentials) {
      const variable = existential.variable;
      const alreadyUsed = sequent.context.some(
        (hypothesis) =>
          matchFormula(existential.body, hypothesis, new Set([variable])) !== null,
      );
      if (alreadyUsed) {
        continue;
      }

      // The witness must be free neither in the context nor in the goal.
      const witnessVariable = freshVariable(
        variable,
        freeVariablesOf([...sequent.context, sequent.goal, existential]),
      );
      const renamed =
        witnessVariable === variable
          ? existential
          : Formula.exists(
              witnessVariable,
              existential.body.substituteVariable(variable, Term.var(witnessVariable)),
            );

      const existentialProof = await provePremise(sequent.withGoal(renamed));
      if (!existentialProof) {
        continue;
      }

      const witnessProof = await provePremise(sequent.addToContext(renamed.body));
      if (!witnessProof) {
        continue;
      }

      return makeNode(sequent, "exists-elim", [existentialProof, witnessProof], {
        formula: renamed.body.clone(),
      });
    }

    return null;
  }

  /**
   * Formulas the search may introduce: subformulas of the exercise, plus in
   * first-order logic those of the current sequent (instances created by the
   * quantifier rules).
   */
  private candidateFormulas(sequent: Sequent): Formula[] {
    if (!this.isFirstOrder) {
      return this.formulaPool;
    }
    return uniqueFormulas([
      ...this.formulaPool,
      ...sequent.goal.subformulas(),
      ...sequent.context.flatMap((formula) => formula.subformulas()),
    ]);
  }

  private universalCandidates(candidates: Formula[], goal: Formula): Formula[] {
    return prioritizeFormulas(
      uniqueFormulas(
        candidates
          .filter((formula) => formula.type === "forall")
          .map((universal) => instantiateUniversal(universal, goal))
          .filter((formula): formula is Formula => formula !== null),
      ),
      this.rootContext,
    );
  }

  private implicationCandidates(candidates: Formula[], goal: Formula): Formula[] {
    return prioritizeFormulas(
      uniqueFormulas(
        candidates
          .filter((formula) => formula.type === "imp")
          .map((implication) => instantiateForPart(implication, implication.right, goal))
          .filter((formula): formula is Formula => formula !== null),
      ),
      this.rootContext,
    );
  }

  private conjunctionCandidates(candidates: Formula[], goal: Formula): Formula[] {
    return prioritizeFormulas(
      uniqueFormulas(
        candidates
          .filter((formula) => formula.type === "and")
          .flatMap((conjunction) => [
            instantiateForPart(conjunction, conjunction.left, goal),
            instantiateForPart(conjunction, conjunction.right, goal),
          ])
          .filter((formula): formula is Formula => formula !== null),
      ),
      this.rootContext,
    );
  }

  /** Terms tried for ∃i: free variables of the sequent, then terms built on them. */
  private witnessTerms(sequent: Sequent): Term[] {
    const goal = sequent.goal;
    const freeVariables = freeVariablesOf([...sequent.context, goal]);
    const terms = new Map<string, Term>();
    const addTerm = (term: Term) => {
      const key = term.toString();
      if (!terms.has(key)) {
        terms.set(key, term);
      }
    };

    freeVariablesOf(sequent.context).forEach((variable) => addTerm(Term.var(variable)));
    freeVariables.forEach((variable) => addTerm(Term.var(variable)));

    [...sequent.context, goal, ...this.rootContext, this.rootGoal]
      .flatMap((formula) => formula.subterms())
      .filter((term) => !term.isVariable)
      .filter((term) => [...term.variables()].every((variable) => freeVariables.has(variable)))
      .forEach(addTerm);

    // Any element of the domain will do when nothing is known.
    addTerm(Term.var(freshVariable(goal.variable, freeVariables)));

    return [...terms.values()].slice(0, MAX_WITNESS_TERMS);
  }
}

export const solveProof = async (
  goal: Formula,
  hypotheses: Formula[],
  options: ProofSearchOptions = {},
): Promise<ProofSearchResult> => {
  const searcher = new ProofSearcher(goal, hypotheses, options);
  return searcher.search();
};
