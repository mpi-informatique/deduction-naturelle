// Main App component

import React, { useState, useCallback, useRef, useEffect, startTransition } from "react";
import { Formula, FormulaParser, splitFormulaList } from "./formulas";
import { Term } from "./terms";
import { ProofTree, ProofResult, ProofNode, ProofMessageKey } from "./proof";
import { solveProof } from "./solver";
import {
  Exercise,
  ParsedExercise,
  exercises,
  parseExercise,
} from "./exercises";
import { ModalRuleName, isModalRuleName, RuleName } from "./rules";
import { ExerciseList } from "./components/ExerciseList";
import { ProofNodeDisplay } from "./components/ProofTree";
import { Latex } from "./components/Latex";
import { RulePanel } from "./components/RulePanel";
import { SyntaxHelpBadge } from "./components/SyntaxHelpBadge";
import { Modal } from "./components/Modal";
import { useLanguage, LanguageSelector } from "./i18n";
import { NotationRule } from "./notation";

type MessageType = "success" | "error" | "info";

interface Message {
  text: string;
  type: MessageType;
}

type RuleInput =
  | { kind: "formula"; formula: Formula }
  | { kind: "term"; term: Term }
  | { kind: "variable"; name: string };

interface ModalConfig {
  action: ModalRuleName;
  // What the input fields hold. Formula fields are combined through
  // formulaTemplate, where {Name} stands for the field Name.
  inputKind: RuleInput["kind"];
  // Input fields, also used as placeholders.
  variableNames: string[];
  formulaTemplate?: string;
  hint?: string;
}

// Connectives that need parentheses when inserted inside a formula.
const LOOSE_FORMULA_TYPES = new Set(["and", "or", "imp", "forall", "exists"]);

const applyRuleInput = (
  tree: ProofTree,
  action: ModalRuleName,
  input: RuleInput,
): ProofResult | null => {
  if (input.kind === "term") {
    return action === "exists-intro" ? tree.applyExistsIntro(input.term) : null;
  }
  if (input.kind === "variable") {
    return action === "forall-intro" ? tree.applyForallIntro(input.name) : null;
  }

  const { formula } = input;
  switch (action) {
    case "imp-elim":
      return tree.applyImpElim(formula);
    case "and-elim-left":
      return tree.applyAndElimLeft(formula);
    case "and-elim-right":
      return tree.applyAndElimRight(formula);
    case "or-elim":
      return tree.applyOrElim(formula);
    case "neg-elim":
      return tree.applyNegElim(formula);
    case "forall-elim":
      return tree.applyForallElim(formula);
    case "exists-elim":
      return tree.applyExistsElim(formula);
    default:
      return null;
  }
};

const App: React.FC = () => {
  const { t } = useLanguage();
  const [isDarkMode, setIsDarkMode] = useState(() =>
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );
  const [currentExercise, setCurrentExercise] = useState<Exercise | null>(null);
  const [parsedExercise, setParsedExercise] = useState<ParsedExercise | null>(
    null,
  );
  const [proofTree, setProofTree] = useState<ProofTree | null>(null);
  const proofTreeRef = useRef<ProofTree | null>(null);
  const [, setVersion] = useState(0); // Used to trigger re-renders
  const [message, setMessage] = useState<Message | null>(null);
  const messageTimeoutRef = useRef<number | null>(null);
  const solveAbortRef = useRef<AbortController | null>(null);
  const solveRequestIdRef = useRef(0);
  const [initialSequent, setInitialSequent] = useState(
    () => new URLSearchParams(window.location.search).get("sequent"),
  );
  const [modalState, setModalState] = useState<ModalConfig | null>(null);
  const [panelModalValues, setPanelModalValues] = useState<
    Record<string, string>
  >({});
  const panelInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const activeInputNameRef = useRef<string | null>(null);
  const [isRulesDrawerOpen, setIsRulesDrawerOpen] = useState(false);
  const [notationRule, setNotationRule] = useState<NotationRule | null>(null);
  const [isNotationModalOpen, setIsNotationModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [notationInput, setNotationInput] = useState("");
  const [isSolving, setIsSolving] = useState(false);
  const [isFiltersDrawerOpen, setIsFiltersDrawerOpen] = useState(
    () => window.matchMedia("(min-width: 768px)").matches,
  );
  const filterDrawerPadding = !currentExercise && isFiltersDrawerOpen
    ? "md:pl-[calc(var(--filters-drawer-width)+0.5rem)]"
    : "";

  const proofMessages = useCallback(() => {
    const entries: Record<ProofMessageKey, string> = {
      noGoalSelected: t.noGoalSelected,
      goalMustBeFalsum: t.goalMustBeFalsum,
      proofHypothesisNotInContext: t.proofHypothesisNotInContext,
      proofHypothesisGoalMismatch: t.proofHypothesisGoalMismatch,
      proofGoalNotImplication: t.proofGoalNotImplication,
      proofSelectedNotImplication: t.proofSelectedNotImplication,
      proofImplicationConclusionMismatch: t.proofImplicationConclusionMismatch,
      proofGoalNotConjunction: t.proofGoalNotConjunction,
      proofSelectedNotConjunction: t.proofSelectedNotConjunction,
      proofConjunctionLeftMismatch: t.proofConjunctionLeftMismatch,
      proofConjunctionRightMismatch: t.proofConjunctionRightMismatch,
      proofGoalNotDisjunction: t.proofGoalNotDisjunction,
      proofSelectedNotDisjunction: t.proofSelectedNotDisjunction,
      proofGoalNotNegation: t.proofGoalNotNegation,
      proofGoalNotExcludedMiddle: t.proofGoalNotExcludedMiddle,
      proofGoalNotUniversal: t.proofGoalNotUniversal,
      proofGoalNotExistential: t.proofGoalNotExistential,
      proofSelectedNotUniversal: t.proofSelectedNotUniversal,
      proofSelectedNotExistential: t.proofSelectedNotExistential,
      proofGoalNotInstance: t.proofGoalNotInstance,
      proofVariableFreeInContext: t.proofVariableFreeInContext,
      proofVariableFreeInGoal: t.proofVariableFreeInGoal,
      proofVariableFreeInQuantified: t.proofVariableFreeInQuantified,
    };
    return entries;
  }, [t]);

  // Force re-render without losing the class instance
  const forceUpdate = useCallback(() => {
    setVersion((v) => v + 1);
  }, []);

  const showMessage = useCallback((text: string, type: MessageType) => {
    if (messageTimeoutRef.current !== null) {
      window.clearTimeout(messageTimeoutRef.current);
      messageTimeoutRef.current = null;
    }
    setMessage({ text, type });
    if (type !== "success") {
      messageTimeoutRef.current = window.setTimeout(() => {
        setMessage(null);
        messageTimeoutRef.current = null;
      }, 5000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (messageTimeoutRef.current !== null) {
        window.clearTimeout(messageTimeoutRef.current);
      }
      solveAbortRef.current?.abort();
      solveAbortRef.current = null;
    };
  }, []);

  const stopSolving = useCallback(() => {
    solveRequestIdRef.current += 1;
    solveAbortRef.current?.abort();
    solveAbortRef.current = null;
    setIsSolving(false);
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const handleChange = (event: MediaQueryListEvent) => {
      setIsDarkMode(event.matches);
    };

    setIsDarkMode(mediaQuery.matches);
    mediaQuery.addEventListener("change", handleChange);

    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, []);

  const startExercise = useCallback(
    (exercise: Exercise, parsed: ParsedExercise) => {
      stopSolving();
      const tree = new ProofTree(
        parsed.goalFormula,
        parsed.hypothesesFormulas,
        proofMessages(),
      );
      setCurrentExercise(exercise);
      setParsedExercise(parsed);
      setProofTree(tree);
      proofTreeRef.current = tree;
      setIsRulesDrawerOpen(false);
      setIsFiltersDrawerOpen(false);
      setNotationRule(null);
      setIsNotationModalOpen(false);
      setIsResetModalOpen(false);
      setNotationInput("");
      setModalState(null);
      setMessage(null);
    },
    [proofMessages, stopSolving],
  );

  const selectExercise = useCallback(
    (exercise: Exercise) => {
      const parsed = parseExercise(exercise);
      startExercise(exercise, parsed);
    },
    [startExercise],
  );

  const createCustomSequent = useCallback(
    (goal: string, hypotheses: string[]) => {
      try {
        const customExercise: Exercise = {
          goal,
          hypotheses,
          difficulty: "medium",
          rules: [],
        };

        const parsed: ParsedExercise = {
          ...customExercise,
          goalFormula: FormulaParser.parse(goal),
          hypothesesFormulas: hypotheses.map((h) => FormulaParser.parse(h)),
        };

        startExercise(customExercise, parsed);
      } catch (e) {
        showMessage(`${t.invalidFormula}: ${(e as Error).message}`, "error");
      }
    },
    [startExercise, showMessage, t],
  );

  useEffect(() => {
    if (initialSequent === null) return;
    setInitialSequent(null);

    const parts = initialSequent.split("|-");
    if (parts.length !== 2) {
      showMessage(t.invalidFormula, "error");
      return;
    }

    const [context, goal] = parts;
    createCustomSequent(goal.trim(), splitFormulaList(context));
  }, [initialSequent, createCustomSequent, showMessage, t.invalidFormula]);

  const resetProof = useCallback(() => {
    setIsResetModalOpen(false);
    if (parsedExercise) {
      stopSolving();
      const tree = new ProofTree(
        parsedExercise.goalFormula,
        parsedExercise.hypothesesFormulas,
        proofMessages(),
      );
      setProofTree(tree);
      proofTreeRef.current = tree;
      setNotationRule(null);
      setIsNotationModalOpen(false);
      setIsResetModalOpen(false);
      setNotationInput("");
      setModalState(null);
      setMessage(null);
    }
  }, [parsedExercise, proofMessages, stopSolving]);

  const backToExercises = useCallback(() => {
    stopSolving();
    setCurrentExercise(null);
    setParsedExercise(null);
    setProofTree(null);
    proofTreeRef.current = null;
    setIsRulesDrawerOpen(false);
    setIsFiltersDrawerOpen(window.matchMedia("(min-width: 768px)").matches);
    setNotationRule(null);
    setIsNotationModalOpen(false);
    setNotationInput("");
    setModalState(null);
    setMessage(null);
  }, [stopSolving]);

  const openNotationModal = useCallback(() => {
    setIsNotationModalOpen(true);
  }, []);

  const closeNotationModal = useCallback(() => {
    setIsNotationModalOpen(false);
  }, []);

  const applyNotation = useCallback(() => {
    try {
      const trimmedInput = notationInput.trim();

      if (!trimmedInput) {
        setNotationRule(null);
        setNotationInput("");
        setIsNotationModalOpen(false);
        return;
      }

      const formulas = splitFormulaList(trimmedInput).map((value) =>
        FormulaParser.parse(value),
      );

      if (formulas.length === 1) {
        setNotationRule({
          type: "formula",
          formula: formulas[0],
        });
        setIsNotationModalOpen(false);
        return;
      }

      setNotationRule({
        type: "set",
        formulas,
      });
      setIsNotationModalOpen(false);
    } catch (e) {
      showMessage(`${t.invalidFormula}: ${(e as Error).message}`, "error");
    }
  }, [notationInput, showMessage, t]);

  const goToNextExercise = useCallback(() => {
    if (exercises.length === 0) return;

    if (!currentExercise) {
      selectExercise(exercises[0]);
      return;
    }

    const currentIndex = exercises.indexOf(currentExercise);
    const nextIndex =
      currentIndex >= 0 ? (currentIndex + 1) % exercises.length : 0;
    selectExercise(exercises[nextIndex]);
  }, [currentExercise, selectExercise]);

  const copyToClipboard = useCallback(
    (getText: () => string, successMessage: string, failureMessage: string) => {
      if (!navigator.clipboard?.writeText) {
        showMessage(failureMessage, "error");
        return;
      }

      try {
        void navigator.clipboard.writeText(getText()).then(
          () => showMessage(successMessage, "success"),
          () => showMessage(failureMessage, "error"),
        );
      } catch {
        showMessage(failureMessage, "error");
      }
    },
    [showMessage],
  );

  const exportProofToLatex = useCallback(() => {
    const root = proofTreeRef.current?.root;

    if (!root) {
      showMessage(t.proofNothingToExport, "error");
      return;
    }

    copyToClipboard(
      () => root.toLatexDocument(),
      t.proofExportedToClipboard,
      t.proofExportFailed,
    );
  }, [copyToClipboard, showMessage, t]);

  // Copies the goal of the selected sequent in a form accepted by the input
  // fields, to paste it into a rule input or a custom sequent.
  const copySelectedFormula = useCallback(() => {
    const goal = proofTreeRef.current?.selectedNode?.sequent.goal;
    if (!goal) {
      showMessage(t.noGoalSelected, "error");
      return;
    }
    const text = goal.toText();
    copyToClipboard(() => text, `${t.formulaCopied} ${text}`, t.formulaCopyFailed);
  }, [copyToClipboard, showMessage, t]);

  // Ctrl+C without any text selection copies the selected goal.
  useEffect(() => {
    const handleCopy = (event: ClipboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (
        target?.closest("input, textarea, [contenteditable='true']") ||
        window.getSelection()?.toString() ||
        !event.clipboardData
      ) {
        return;
      }
      const goal = proofTreeRef.current?.selectedNode?.sequent.goal;
      if (!goal) return;
      const text = goal.toText();
      event.clipboardData.setData("text/plain", text);
      event.preventDefault();
      showMessage(`${t.formulaCopied} ${text}`, "success");
    };

    document.addEventListener("copy", handleCopy);
    return () => document.removeEventListener("copy", handleCopy);
  }, [showMessage, t]);

  const undo = useCallback(() => {
    stopSolving();
    if (proofTree?.undo()) {
      setModalState(null);
      forceUpdate();
      showMessage(t.undidLastAction, "info");
    } else {
      showMessage(t.nothingToUndo, "error");
    }
  }, [proofTree, showMessage, forceUpdate, stopSolving, t]);

  const deleteSelectedBranch = useCallback(() => {
    if (proofTree?.deleteSelectedBranch()) {
      stopSolving();
      // Keep the edited tree if a solver result is queued for rendering.
      proofTreeRef.current = proofTree;
      setProofTree(proofTree);
      setModalState(null);
      setMessage(null);
      forceUpdate();
    }
  }, [proofTree, stopSolving, forceUpdate]);

  const cancelSolve = useCallback(() => {
    stopSolving();
    showMessage(t.proofSearchCancelled, "info");
  }, [showMessage, stopSolving, t]);

  const solveCurrentProof = useCallback(async () => {
    if (!parsedExercise) {
      showMessage(t.noGoalSelected, "error");
      return;
    }

    stopSolving();

    const requestId = solveRequestIdRef.current + 1;
    solveRequestIdRef.current = requestId;

    const controller = new AbortController();
    solveAbortRef.current = controller;
    setIsSolving(true);
    setModalState(null);
    setMessage({ text: t.proofSearchInProgress, type: "info" });

    try {
      const result = await solveProof(
        parsedExercise.goalFormula,
        parsedExercise.hypothesesFormulas,
        {
          signal: controller.signal,
        },
      );

      if (solveRequestIdRef.current !== requestId) {
        return;
      }

      solveAbortRef.current = null;
      setIsSolving(false);

      if (result.aborted) {
        return;
      }

      if (!result.root) {
        showMessage(t.proofSearchNoSolution, "error");
        return;
      }

      const solvedTree = new ProofTree(
        parsedExercise.goalFormula,
        parsedExercise.hypothesesFormulas,
        proofMessages(),
      );
      solvedTree.root = result.root;
      solvedTree.selectedNode = solvedTree.findFirstOpenGoal();
      proofTreeRef.current = solvedTree;

      startTransition(() => {
        setProofTree(solvedTree);
      });

      setMessage({ text: t.proofCompletedWithAxioms, type: "success" });
    } catch {
      if (solveRequestIdRef.current !== requestId || controller.signal.aborted) {
        return;
      }

      solveAbortRef.current = null;
      setIsSolving(false);
      showMessage(t.unknownError, "error");
    }
  }, [parsedExercise, proofMessages, showMessage, stopSolving, t]);

  const handleNodeClick = useCallback(
    (node: ProofNode) => {
      if (!proofTree) return;
      if (proofTree.selectedNode !== node) {
        setModalState(null);
      }
      proofTree.selectedNode = node;
      if (node.isOpen) {
        setIsRulesDrawerOpen(true);
      }
      forceUpdate();
    },
    [proofTree, forceUpdate],
  );

  const handleResult = useCallback(
    (result: ProofResult) => {
      if (result.success) {
        forceUpdate();
        setMessage(null);
        // Check completion
        if (proofTreeRef.current?.isComplete()) {
          showMessage(t.proofCompletedWithAxioms, "success");
        }
      } else {
        showMessage(result.error || t.unknownError, "error");
      }
    },
    [showMessage, forceUpdate, t],
  );

  const handleModalSubmit = useCallback(
    (input: RuleInput) => {
      stopSolving();
      const tree = proofTreeRef.current;
      if (!tree?.selectedNode?.isOpen || !modalState) return;

      const result = applyRuleInput(tree, modalState.action, input);
      if (!result) return;

      handleResult(result);
      setModalState(null);
      setIsRulesDrawerOpen(false);
    },
    [modalState, handleResult, stopSolving],
  );

  const submitPanelRuleInput = useCallback(() => {
    if (!modalState) return;

    const { inputKind, variableNames } = modalState;
    const invalidInputLabel =
      inputKind === "term"
        ? t.invalidTerm
        : inputKind === "variable"
          ? t.invalidVariable
          : t.invalidFormula;
    const values = variableNames.map((variableName) =>
      (panelModalValues[variableName] ?? "").trim(),
    );
    const missingIndex = values.findIndex((value) => !value);
    if (missingIndex >= 0) {
      showMessage(`${invalidInputLabel}: ${variableNames[missingIndex]}`, "error");
      return;
    }

    try {
      let input: RuleInput;
      if (inputKind === "term") {
        input = { kind: "term", term: FormulaParser.parseTerm(values[0]) };
      } else if (inputKind === "variable") {
        input = { kind: "variable", name: FormulaParser.parseVariable(values[0]) };
      } else {
        const formulaText = variableNames.reduce(
          (text, variableName, index) =>
            text.split(`{${variableName}}`).join(`(${values[index]})`),
          modalState.formulaTemplate ?? "",
        );
        input = { kind: "formula", formula: FormulaParser.parse(formulaText) };
      }
      handleModalSubmit(input);
    } catch (e) {
      showMessage(`${invalidInputLabel}: ${(e as Error).message}`, "error");
    }
  }, [modalState, panelModalValues, handleModalSubmit, showMessage, t]);

  const handlePanelRuleInputKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitPanelRuleInput();
      } else if (e.key === "Escape") {
        setModalState(null);
      }
    },
    [submitPanelRuleInput],
  );

  useEffect(() => {
    if (
      !modalState ||
      (!isRulesDrawerOpen && !window.matchMedia("(min-width: 768px)").matches)
    ) return;
    const timeoutId = window.setTimeout(() => {
      const firstName = modalState.variableNames[0];
      const input = panelInputRefs.current[firstName];
      if (!input) return;
      activeInputNameRef.current = firstName;
      input.focus();
    }, 0);
    return () => window.clearTimeout(timeoutId);
  }, [modalState, isRulesDrawerOpen]);

  // Inserts a formula of the sequent at the cursor of the last focused field.
  const insertIntoRuleInput = useCallback(
    (formula: Formula) => {
      if (!modalState) return;
      const activeName = activeInputNameRef.current;
      const name =
        activeName && modalState.variableNames.includes(activeName)
          ? activeName
          : modalState.variableNames[0];
      const input = panelInputRefs.current[name];
      const current = panelModalValues[name] ?? "";
      const start = input?.selectionStart ?? current.length;
      const end = input?.selectionEnd ?? current.length;
      const before = current.slice(0, start);
      const after = current.slice(end);
      const text = formula.toText();
      const inserted =
        (before.trim() || after.trim()) && LOOSE_FORMULA_TYPES.has(formula.type)
          ? `(${text})`
          : text;
      const caret = before.length + inserted.length;

      setPanelModalValues((prev) => ({ ...prev, [name]: before + inserted + after }));
      window.requestAnimationFrame(() => {
        input?.focus();
        input?.setSelectionRange(caret, caret);
      });
    },
    [modalState, panelModalValues],
  );

  const applyRule = useCallback(
    (ruleName: RuleName) => {
      stopSolving();
      setModalState(null);

      if (!proofTree?.selectedNode?.isOpen) {
        showMessage(t.noGoalSelected, "error");
        return;
      }

      const node = proofTree.selectedNode;
      let result: ProofResult;

      // Opens the input fields of the rule, empty.
      const openRuleInput = (config: ModalConfig) => {
        setPanelModalValues({});
        setModalState(config);
      };

      switch (ruleName) {
        case "axiom": {
          const hypotheses = node.sequent.context;
          const matchingHypotheses = hypotheses.filter((h) =>
            h.equals(node.sequent.goal),
          );

          if (matchingHypotheses.length === 0) {
            showMessage(t.noHypothesisMatches, "error");
            return;
          }
          result = proofTree.applyAxiom(matchingHypotheses[0]);
          break;
        }

        case "te":
          result = proofTree.applyTe();
          break;

        case "imp-intro":
          result = proofTree.applyImpIntro();
          break;

        case "imp-elim":
          openRuleInput({
            formulaTemplate: `({X}) -> (${node.sequent.goal.toString()})`,
            variableNames: ["X"],
            action: "imp-elim",
            inputKind: "formula",
          });
          return;

        case "and-intro":
          result = proofTree.applyAndIntro();
          break;

        case "and-elim-left":
          openRuleInput({
            formulaTemplate: `(${node.sequent.goal.toString()}) & ({Y})`,
            variableNames: ["Y"],
            action: "and-elim-left",
            inputKind: "formula",
          });
          return;

        case "and-elim-right":
          openRuleInput({
            formulaTemplate: `({X}) & (${node.sequent.goal.toString()})`,
            variableNames: ["X"],
            action: "and-elim-right",
            inputKind: "formula",
          });
          return;

        case "or-intro-left":
          result = proofTree.applyOrIntroLeft();
          break;

        case "or-intro-right":
          result = proofTree.applyOrIntroRight();
          break;

        case "or-elim":
          openRuleInput({
            formulaTemplate: "{X} | {Y}",
            variableNames: ["X", "Y"],
            action: "or-elim",
            inputKind: "formula",
          });
          return;

        case "neg-intro":
          result = proofTree.applyNegIntro();
          break;

        case "neg-elim":
          if (node.sequent.goal.type !== "bot") {
            showMessage(t.goalMustBeFalsum, "error");
            return;
          }
          openRuleInput({
            formulaTemplate: "{X}",
            variableNames: ["X"],
            action: "neg-elim",
            inputKind: "formula",
          });
          return;

        case "bot-elim":
          result = proofTree.applyBotElim();
          break;

        case "raa":
          result = proofTree.applyraa();
          break;

        case "forall-intro":
          if (node.sequent.goal.type !== "forall") {
            showMessage(t.proofGoalNotUniversal, "error");
            return;
          }
          openRuleInput({
            action: "forall-intro",
            inputKind: "variable",
            variableNames: ["x"],
            hint: t.forallIntroHint,
          });
          return;

        case "forall-elim":
          openRuleInput({
            action: "forall-elim",
            inputKind: "formula",
            variableNames: ["∀x. X"],
            formulaTemplate: "{∀x. X}",
            hint: t.forallElimHint,
          });
          return;

        case "exists-intro":
          if (node.sequent.goal.type !== "exists") {
            showMessage(t.proofGoalNotExistential, "error");
            return;
          }
          openRuleInput({
            action: "exists-intro",
            inputKind: "term",
            variableNames: ["t"],
            hint: t.existsIntroHint,
          });
          return;

        case "exists-elim":
          openRuleInput({
            action: "exists-elim",
            inputKind: "formula",
            variableNames: ["∃x. X"],
            formulaTemplate: "{∃x. X}",
            hint: t.existsElimHint,
          });
          return;

        default:
          showMessage(t.unknownRule, "error");
          return;
      }

      setModalState(null);
      handleResult(result);
    },
    [proofTree, showMessage, handleResult, stopSolving, t],
  );

  const handleRuleClick = useCallback(
    (ruleName: RuleName) => {
      applyRule(ruleName);
      const requiresInlineForm = isModalRuleName(ruleName);

      if (!requiresInlineForm) {
        setIsRulesDrawerOpen(false);
      }
    },
    [applyRule],
  );

  const toggleDarkMode = useCallback(() => {
    setIsDarkMode((prev) => !prev);
  }, []);

  const toggleLeftPanel = useCallback(() => {
    if (currentExercise) {
      setIsRulesDrawerOpen((prev) => !prev);
      return;
    }
    setIsFiltersDrawerOpen((prev) => !prev);
  }, [currentExercise]);

  if (initialSequent !== null) return null;

  const selectedNode = proofTree?.selectedNode ?? null;
  // Hypotheses and goal of the selected sequent, offered for insertion in the
  // formula fields of a rule.
  const sequentFormulas = selectedNode
    ? [...selectedNode.sequent.context, selectedNode.sequent.goal].filter(
      (formula, index, all) =>
        all.findIndex((other) => other.toString() === formula.toString()) === index,
    )
    : [];
  const isFirstOrderExercise = parsedExercise
    ? [parsedExercise.goalFormula, ...parsedExercise.hypothesesFormulas].some(
      (formula) => formula.isFirstOrder,
    )
    : false;

  return (
    <div
      className={`${isDarkMode ? "dark" : ""} min-h-screen [--filters-drawer-width:290px] [--rules-drawer-width:19rem] ${isDarkMode ? "bg-slate-900 text-slate-100" : "bg-slate-100 text-slate-800"}`}
    >
      <header
        className={`${isDarkMode ? "bg-slate-950 text-slate-100" : "bg-blue-900 text-white"} sticky top-0 z-30 px-2 py-1.5 ${currentExercise ? "md:pl-[calc(var(--rules-drawer-width)+0.5rem)]" : filterDrawerPadding}`}
      >
        <div className="flex flex-wrap min-[360px]:flex-nowrap items-center justify-between gap-x-2 gap-y-1 sm:gap-3">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
            <button
              onClick={toggleLeftPanel}
              aria-label={currentExercise ? t.inferenceRules : t.filters}
              aria-expanded={currentExercise ? isRulesDrawerOpen : isFiltersDrawerOpen}
              aria-controls={currentExercise ? "proof-rules-drawer" : undefined}
              className={`${isDarkMode ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700" : "bg-white/15 hover:bg-white/25 text-white border-white/30"} inline-flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 shrink-0 rounded-xl border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent ${currentExercise ? "md:hidden" : ""}`}
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>

            <h1 className="text-sm sm:text-lg font-bold leading-tight">
              <span className="lg:hidden">Déduction Naturelle</span>
              <span className="hidden lg:inline">{t.appTitle}</span>
            </h1>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0 ml-auto">
            <a
              href="https://mpi-informatique.github.io/"
              title="MPI Informatique"
              className={`${isDarkMode ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700" : "bg-white/15 hover:bg-white/25 text-white border-white/30"} inline-flex items-center justify-center h-9 px-2 sm:h-11 sm:px-3 text-sm font-semibold rounded-xl border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80`}
            >MPI</a>
            <button
              onClick={backToExercises}
              aria-label={t.home}
              className={`${isDarkMode ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700" : "bg-white/15 hover:bg-white/25 text-white border-white/30"} inline-flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 shrink-0 rounded-xl border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent`}
            >
              <svg
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M3 12l9-9 9 9M4.5 10.5V21h15v-10.5"
                />
              </svg>
            </button>
            <a
              href="https://github.com/mpi-informatique/deduction-naturelle"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={t.github}
              className={`${isDarkMode ? "bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700" : "bg-white/15 hover:bg-white/25 text-white border-white/30"} inline-flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 shrink-0 rounded-xl border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent`}
            >
              <svg
                className="w-6 h-6"
                fill="currentColor"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.4 7.86 10.92.57.1.78-.25.78-.56 0-.28-.01-1.02-.01-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.32-1.27-1.67-1.27-1.67-1.04-.7.08-.68.08-.68 1.15.08 1.75 1.18 1.75 1.18 1.02 1.74 2.67 1.24 3.32.95.1-.74.4-1.24.72-1.53-2.56-.3-5.25-1.28-5.25-5.71 0-1.26.45-2.28 1.18-3.08-.12-.3-.51-1.52.11-3.17 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.65.23 2.87.11 3.17.74.8 1.18 1.82 1.18 3.08 0 4.44-2.7 5.41-5.27 5.7.41.36.77 1.06.77 2.14 0 1.55-.01 2.8-.01 3.18 0 .31.2.67.79.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"
                />
              </svg>
            </a>
            <button
              onClick={toggleDarkMode}
              aria-label={isDarkMode ? t.lightMode : t.darkMode}
              className={`${isDarkMode ? "bg-slate-700 hover:bg-slate-600 text-slate-100 border-slate-600" : "bg-white/15 hover:bg-white/25 text-white border-white/30"} inline-flex items-center justify-center w-9 h-9 sm:w-11 sm:h-11 shrink-0 rounded-xl border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-transparent`}
            >
              {isDarkMode ? (
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M21 12.79A9 9 0 0 1 11.21 3c0 .07-.01.14-.01.21A9 9 0 1 0 20.79 13c.07 0 .14-.01.21-.01Z"
                  />
                </svg>
              ) : (
                <svg
                  className="w-6 h-6"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 3v2.25M12 18.75V21M3 12h2.25M18.75 12H21M5.64 5.64l1.59 1.59M16.77 16.77l1.59 1.59M5.64 18.36l1.59-1.59M16.77 7.23l1.59-1.59M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z"
                  />
                </svg>
              )}
            </button>
            <LanguageSelector />
          </div>
        </div>
      </header>

      <main className={currentExercise ? "py-2 md:pl-[var(--rules-drawer-width)]" : `p-2 ${filterDrawerPadding}`}>
        {!currentExercise ? (
          <div className="mx-auto max-w-[112rem]">
            <ExerciseList
              exercises={exercises}
              onSelect={selectExercise}
              onCreateCustomSequent={createCustomSequent}
              isDrawerOpen={isFiltersDrawerOpen}
              onDrawerOpenChange={setIsFiltersDrawerOpen}
            />
          </div>
        ) : (
          <>
            {/* Proof Tree */}
            <div
              className="mb-2 w-full overflow-x-auto border-y border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"
            >
              <div className="flex min-h-24 w-max min-w-full items-center justify-center px-3 py-2">
                {proofTree?.root ? (
                  <ProofNodeDisplay
                    node={proofTree.root}
                    selectedNode={selectedNode}
                    onNodeClick={handleNodeClick}
                    notationRule={notationRule}
                  />
                ) : (
                  <p className="text-sm text-slate-600 dark:text-slate-300">{t.emptyProofTree}</p>
                )}
              </div>
            </div>

            {/* Controls */}
            <div className="mb-2 flex flex-wrap justify-center gap-1.5 px-2">
              <button type="button" className="proof-control" onClick={() => setIsResetModalOpen(true)}>
                {t.resetProof}
              </button>
              <button type="button" className="proof-control" onClick={undo}>
                {t.undo}
              </button>
              <button
                type="button"
                className="proof-control proof-control-delete"
                disabled={!selectedNode}
                onClick={deleteSelectedBranch}
              >
                {t.deleteBranch}
              </button>
              <button
                type="button"
                className={`proof-control ${isSolving ? "proof-control-stop" : ""}`}
                onClick={isSolving ? cancelSolve : () => void solveCurrentProof()}
              >
                {isSolving ? t.cancelSolve : t.solveProof}
              </button>
              <button
                type="button"
                className="proof-control"
                disabled={!selectedNode}
                title={t.copyFormulaTitle}
                onClick={copySelectedFormula}
              >
                {t.copyFormula}
              </button>
              <button type="button" className="proof-control" onClick={exportProofToLatex}>
                {t.exportProof}
              </button>
              <button
                type="button"
                className={`proof-control ${notationRule ? "proof-control-active" : ""}`}
                onClick={openNotationModal}
              >
                {t.notation}
              </button>
              <button type="button" className="proof-control" onClick={goToNextExercise}>
                {t.nextExercise}
              </button>
            </div>

            {notationRule && (
              <div className="mb-2 flex justify-center px-2">
                <div className="inline-flex items-center gap-2 rounded-full border-2 border-blue-300 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-900 shadow-sm dark:border-blue-500/60 dark:bg-blue-900/20 dark:text-blue-100">
                  <span>{t.notationCurrent}:</span>
                  <span className="inline-flex items-center gap-1 align-middle rounded-full bg-white/80 px-2 py-1 dark:bg-slate-900/50">
                    <Latex
                      math={
                        notationRule.type === "formula"
                          ? String.raw`\varphi`
                          : String.raw`\Gamma`
                      }
                    />
                    <span>=</span>
                    <Latex
                      math={
                        notationRule.type === "formula"
                          ? notationRule.formula.toLatex()
                          : notationRule.formulas
                            .map((formula) => formula.toLatex())
                            .join(", ")
                      }
                    />
                  </span>
                </div>
              </div>
            )}
          </>
        )}
        {/* Message Area */}
        {message && (
          <div
            className={`m-2 flex items-center justify-center rounded-lg px-3 py-2 text-center text-sm font-semibold ${message.type === "success"
              ? "bg-green-100 border-2 border-green-500 text-green-800 dark:bg-green-900/30 dark:border-green-500 dark:text-green-200"
              : message.type === "error"
                ? "bg-red-100 border-2 border-red-500 text-red-800 dark:bg-red-900/30 dark:border-red-500 dark:text-red-200"
                : "bg-blue-100 border-2 border-blue-500 text-blue-800 dark:bg-blue-900/30 dark:border-blue-500 dark:text-blue-200"
              }`}
          >
            {message.text}
          </div>
        )}
      </main>

      {currentExercise && (
        <>
          <button
            type="button"
            aria-label={t.closeRules}
            className={`fixed inset-0 bg-black/30 z-40 transition-opacity duration-300 md:hidden ${isRulesDrawerOpen
              ? "opacity-100"
              : "invisible opacity-0 pointer-events-none"
              }`}
            onClick={() => setIsRulesDrawerOpen(false)}
          />

          <aside
            id="proof-rules-drawer"
            className={`fixed top-0 left-0 h-full w-[min(var(--rules-drawer-width),calc(100vw-1rem))] flex flex-col border-r border-slate-200 bg-white dark:bg-slate-900 dark:border-slate-700 z-40 transform transition-[transform,visibility] duration-300 ease-out md:visible md:translate-x-0 ${isRulesDrawerOpen ? "translate-x-0" : "invisible -translate-x-full"
              }`}
          >
            <div className="flex items-center justify-between border-b border-slate-200 px-3 py-2 dark:border-slate-700 md:hidden">
              <h2 className="font-semibold">{t.inferenceRules}</h2>
              <button
                type="button"
                aria-label={t.closeRules}
                onClick={() => setIsRulesDrawerOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:hover:bg-slate-800"
              >
                <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
            {modalState?.hint && (
              <p className="px-3 pt-3 text-center text-xs text-slate-600 dark:text-slate-300">
                {modalState.hint}
              </p>
            )}
            {modalState && (
              <div className={`px-3 ${modalState.hint ? "pt-1.5" : "pt-3"} mb-2 grid grid-cols-[2.25rem_1fr_2.25rem] items-center gap-2`}>
                <div className="w-9 h-9" aria-hidden="true" />
                <div className="justify-self-center w-full max-w-md">
                  <div
                    className={`${modalState.variableNames.length === 2 ? "grid grid-cols-2 gap-2" : "flex justify-center"}`}
                  >
                    {modalState.variableNames.map((variableName) => (
                      <div key={variableName}>
                        <div className="flex items-center gap-2">
                          <input
                            ref={(element) => {
                              panelInputRefs.current[variableName] = element;
                            }}
                            onFocus={() => {
                              activeInputNameRef.current = variableName;
                            }}
                            type="text"
                            className="modal-input text-center"
                            style={{ height: "2.125rem" }}
                            placeholder={variableName}
                            aria-label={variableName}
                            value={panelModalValues[variableName] ?? ""}
                            onChange={(e) => {
                              const nextValue = e.target.value;
                              setPanelModalValues((prev) => ({
                                ...prev,
                                [variableName]: nextValue,
                              }));
                            }}
                            onKeyDown={handlePanelRuleInputKeyDown}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="w-9 h-9" aria-hidden="true" />
              </div>
            )}

            {modalState && (
              <div className="mx-3 mb-2">
                <div className="flex gap-2 justify-center mt-0.5">
                  <SyntaxHelpBadge
                    text={t.customSequentSyntaxHelp}
                    tooltipPosition="bottom"
                  />
                  <button
                    className="modal-btn-cancel"
                    onClick={() => setModalState(null)}
                  >
                    {t.cancel}
                  </button>
                  <button
                    className="modal-btn-confirm"
                    onClick={submitPanelRuleInput}
                  >
                    {t.confirm}
                  </button>
                </div>
                {modalState.inputKind === "formula" && sequentFormulas.length > 0 && (
                  <div className="mt-2">
                    <p className="mb-1 text-center text-xs text-slate-600 dark:text-slate-300">
                      {t.sequentFormulas}
                    </p>
                    <div className="flex flex-wrap justify-center gap-1">
                      {sequentFormulas.map((formula) => (
                        <button
                          key={formula.toString()}
                          type="button"
                          className="formula-chip"
                          title={formula.toText()}
                          // Keeps the focus (and the cursor) in the input field.
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => insertIntoRuleInput(formula)}
                        >
                          <Latex math={formula.toLatex()} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <RulePanel
              onRuleClick={handleRuleClick}
              disabled={!selectedNode?.isOpen}
              className={`w-full flex-1 overflow-y-auto px-2 pb-2 ${!modalState ? "pt-2" : ""}`}
              activeRule={modalState?.action}
              showQuantifierRules={isFirstOrderExercise}
            />
          </aside>
        </>
      )}

      <Modal
        isOpen={isResetModalOpen}
        onClose={() => setIsResetModalOpen(false)}
        title={t.resetProof}
      >
        <p>{t.resetProofConfirmation}</p>
        <div className="mt-4 flex justify-center gap-2">
          <button
            type="button"
            className="modal-btn-cancel"
            onClick={() => setIsResetModalOpen(false)}
            autoFocus
          >
            {t.cancel}
          </button>
          <button type="button" className="modal-btn-confirm" onClick={resetProof}>
            {t.resetProof}
          </button>
        </div>
      </Modal>

      <Modal
        isOpen={isNotationModalOpen}
        onClose={closeNotationModal}
        title={t.notation}
      >
        <div className="space-y-4">
          <input
            type="text"
            className="modal-input"
            value={notationInput}
            onChange={(e) => setNotationInput(e.target.value)}
            placeholder={t.notationSetPlaceholder}
          />

          <div className="flex flex-wrap gap-3 justify-center mt-4">
            <SyntaxHelpBadge
              text={t.customSequentSyntaxHelp}
              tooltipPosition="right"
            />
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                className="modal-btn-cancel"
                onClick={closeNotationModal}
              >
                {t.cancel}
              </button>
              <button
                type="button"
                className="modal-btn-confirm"
                onClick={applyNotation}
              >
                {t.notationApply}
              </button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default App;
