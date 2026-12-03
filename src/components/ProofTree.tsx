// Proof tree display component with proper inference lines

import React, { useRef, useEffect, useState } from "react";
import { ProofNode } from "../proof";
import { Formula } from "../formulas";
import {
  NotationRule,
  renderContextWithNotationLatex,
  renderFormulaWithNotationLatex,
} from "../notation";
import { Latex } from "./Latex";
import { ruleLabelLatexByProofRule } from "../ruleLabels";
import { useLanguage } from "../i18n";

interface ProofNodeDisplayProps {
  node: ProofNode;
  selectedNode: ProofNode | null;
  onNodeClick: (node: ProofNode) => void;
  notationRule?: NotationRule | null;
}

const renderFormulaLatex = (
  formula: Formula,
  notationRule?: NotationRule | null,
): string => renderFormulaWithNotationLatex(formula, notationRule);

const renderContextLatex = (
  context: Formula[],
  notationRule?: NotationRule | null,
): string => renderContextWithNotationLatex(context, notationRule);

const SequentDisplay: React.FC<{
  context: Formula[];
  goal: Formula;
  isSelected: boolean;
  isComplete: boolean;
  isAxiom: boolean;
  onClick: () => void;
  notationRule?: NotationRule | null;
}> = ({
  context,
  goal,
  isSelected,
  isComplete,
  isAxiom,
  onClick,
  notationRule,
}) => {
  let className = "node-sequent";
  if (isSelected) className += " selected";
  if (isAxiom) className += " axiom";
  else if (isComplete) className += " completed";
  else className += " open-goal";

  const contextLatex =
    context.length > 0 ? renderContextLatex(context, notationRule) + " " : "";
  const sequentLatex = `${contextLatex}\\vdash ${renderFormulaLatex(goal, notationRule)}`;

  return (
    <button
      type="button"
      className={`${className} focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500`}
      aria-label={`${context.join(", ")} ⊢ ${goal}`.trim()}
      aria-pressed={isSelected}
      onClick={onClick}
    >
      <Latex math={sequentLatex} className="select-none" />
    </button>
  );
};

export const ProofNodeDisplay: React.FC<ProofNodeDisplayProps> = ({
  node,
  selectedNode,
  onNodeClick,
  notationRule,
}) => {
  const { t } = useLanguage();
  const premisesRef = useRef<HTMLDivElement>(null);
  const conclusionRef = useRef<HTMLDivElement>(null);
  const [lineWidth, setLineWidth] = useState<number>(0);

  useEffect(() => {
    // Calculate the width needed for the inference line
    const updateLineWidth = () => {
      const premisesWidth = premisesRef.current?.scrollWidth || 0;
      const conclusionWidth = conclusionRef.current?.scrollWidth || 0;
      // Line should span the max of premises and conclusion, with some padding
      setLineWidth(Math.max(premisesWidth, conclusionWidth, 80));
    };

    updateLineWidth();
    // Use ResizeObserver to handle dynamic content
    const observer = new ResizeObserver(updateLineWidth);
    if (premisesRef.current) observer.observe(premisesRef.current);
    if (conclusionRef.current) observer.observe(conclusionRef.current);

    return () => observer.disconnect();
  }, [node.premises, node.sequent]);

  const getRuleLabel = () => {
    if (!node.rule) return { ruleLatex: "" };
    const ruleLatex =
      ruleLabelLatexByProofRule[node.rule] ?? `\\mathrm{${node.rule}}`;
    return { ruleLatex };
  };

  const ruleLabel = getRuleLabel();
  const hasMissingPremises = node.premises.includes(null);

  return (
    <div className="proof-node">
      {/* Premises */}
      {node.premises.length > 0 && (
        <div ref={premisesRef} className="node-premises">
          {node.premises.map((premise) => premise && (
            <ProofNodeDisplay
              key={premise.id}
              node={premise}
              selectedNode={selectedNode}
              onNodeClick={onNodeClick}
              notationRule={notationRule}
            />
          ))}
        </div>
      )}

      {/* Inference line */}
      {node.rule && (
        <div className="node-line-container" title={hasMissingPremises ? t.missingPremises : undefined}>
          {hasMissingPremises && <span className="sr-only">{t.missingPremises}</span>}
          <div className="flex justify-center">
            <div className="relative inline-flex items-center">
              <div
                className={hasMissingPremises ? "border-t border-dashed border-slate-500 dark:border-slate-400" : "h-px bg-slate-700 dark:bg-slate-300"}
                style={{ width: `${lineWidth}px`, minWidth: "110px" }}
              />
              <span className="absolute left-full ml-1.5 sm:ml-2 top-1/2 -translate-y-1/2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 font-bold whitespace-nowrap">
                <Latex math={ruleLabel.ruleLatex} />
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Conclusion (the sequent) */}
      <div ref={conclusionRef}>
        <SequentDisplay
          context={node.sequent.context}
          goal={node.sequent.goal}
          isSelected={node === selectedNode}
          isComplete={!node.isOpen}
          isAxiom={node.rule === "axiom"}
          onClick={() => onNodeClick(node)}
          notationRule={notationRule}
        />
      </div>
    </div>
  );
};
