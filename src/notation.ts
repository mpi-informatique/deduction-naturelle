import { Formula, formulaToLatex } from "./formulas";

export type NotationRule =
  | {
      type: "formula";
      formula: Formula;
    }
  | {
      type: "set";
      formulas: Formula[];
    };

export const renderFormulaWithNotationLatex = (
  formula: Formula,
  notationRule?: NotationRule | null,
): string =>
  formulaToLatex(formula, (currentFormula) =>
    notationRule?.type === "formula" &&
    currentFormula.equals(notationRule.formula)
      ? "\\varphi"
      : null,
  );

export const renderContextWithNotationLatex = (
  context: Formula[],
  notationRule?: NotationRule | null,
): string => {
  if (notationRule?.type !== "set") {
    return context
      .map((formula) => renderFormulaWithNotationLatex(formula, notationRule))
      .join(", ");
  }

  const matchedIndices: number[] = [];
  const usedTargets = new Array(notationRule.formulas.length).fill(false);

  context.forEach((formula, index) => {
    const targetIndex = notationRule.formulas.findIndex(
      (target, candidateIndex) =>
        !usedTargets[candidateIndex] && formula.equals(target),
    );

    if (targetIndex >= 0) {
      usedTargets[targetIndex] = true;
      matchedIndices.push(index);
    }
  });

  if (usedTargets.some((used) => !used)) {
    return context
      .map((formula) => renderFormulaWithNotationLatex(formula, notationRule))
      .join(", ");
  }

  const matchedIndexSet = new Set(matchedIndices);
  const renderedContext: string[] = [];
  let insertedGamma = false;

  context.forEach((formula, index) => {
    if (matchedIndexSet.has(index)) {
      if (!insertedGamma) {
        renderedContext.push("\\Gamma");
        insertedGamma = true;
      }
      return;
    }

    renderedContext.push(renderFormulaWithNotationLatex(formula, notationRule));
  });

  return renderedContext.join(", ");
};

export const renderNotationDefinitionLatex = (
  notationRule?: NotationRule | null,
): string | null => {
  if (!notationRule) {
    return null;
  }

  if (notationRule.type === "formula") {
    return `\\varphi = ${notationRule.formula.toLatex()}`;
  }

  return `\\Gamma = ${notationRule.formulas
    .map((formula) => formula.toLatex())
    .join(", ")}`;
};
