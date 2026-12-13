// Exercise definitions

import { Formula, FormulaParser } from "./formulas";
import { RuleOperator } from "./rules";

export type RuleType = RuleOperator;

export interface Exercise {
  goal: string;
  hypotheses: string[];
  difficulty: "easy" | "medium" | "hard";
  rules: RuleType[];
}

export interface ParsedExercise extends Exercise {
  goalFormula: Formula;
  hypothesesFormulas: Formula[];
}

export const exercises: Exercise[] = [
  {
    goal: "A -> A",
    hypotheses: [],
    difficulty: "easy",
    rules: ["imp"],
  },
  {
    goal: "B",
    hypotheses: ["A -> B", "A"],
    difficulty: "easy",
    rules: ["imp"],
  },
  {
    goal: "A",
    hypotheses: ["A & B"],
    difficulty: "easy",
    rules: ["and"],
  },
  {
    goal: "A & B",
    hypotheses: ["A", "B"],
    difficulty: "easy",
    rules: ["and"],
  },
  {
    goal: "A | B",
    hypotheses: ["A"],
    difficulty: "easy",
    rules: ["or"],
  },
  {
    goal: "(A -> B) -> (B -> C) -> (A -> C)",
    hypotheses: [],
    difficulty: "medium",
    rules: ["imp"],
  },
  {
    goal: "(A & B) -> (B & A)",
    hypotheses: [],
    difficulty: "medium",
    rules: ["imp", "and"],
  },
  {
    goal: "A & B",
    hypotheses: ["A -> B", "A"],
    difficulty: "medium",
    rules: ["imp", "and"],
  },
  {
    goal: "(A & B -> C) -> (A -> B -> C)",
    hypotheses: [],
    difficulty: "medium",
    rules: ["imp", "and"],
  },
  {
    goal: "(A -> B -> C) -> (A & B -> C)",
    hypotheses: [],
    difficulty: "medium",
    rules: ["imp", "and"],
  },
  {
    goal: "A",
    hypotheses: ["A | 0"],
    difficulty: "medium",
    rules: ["or", "bot"],
  },
  {
    goal: "(A | B) -> (B | A)",
    hypotheses: [],
    difficulty: "medium",
    rules: ["imp", "or"],
  },
  {
    goal: "(A -> B) -> (!B -> !A)",
    hypotheses: [],
    difficulty: "medium",
    rules: ["imp", "neg"],
  },
  {
    goal: "A -> !!A",
    hypotheses: [],
    difficulty: "medium",
    rules: ["imp", "neg"],
  },
  {
    goal: "!A",
    hypotheses: ["A -> B", "!B"],
    difficulty: "medium",
    rules: ["imp", "neg"],
  },
  {
    goal: "((A -> B) & (B -> C) & A) -> C",
    hypotheses: [],
    difficulty: "medium",
    rules: ["imp", "and"],
  },
  {
    goal: "(A & !A) -> B",
    hypotheses: [],
    difficulty: "medium",
    rules: ["imp", "and", "neg", "bot"],
  },
  {
    goal: "!!A -> A",
    hypotheses: [],
    difficulty: "hard",
    rules: ["imp", "neg", "raa"],
  },
  {
    goal: "((A -> B) -> A) -> A",
    hypotheses: [],
    difficulty: "hard",
    rules: ["imp", "bot", "raa"],
  },
  {
    goal: "(A & (B | C)) -> ((A & B) | (A & C))",
    hypotheses: [],
    difficulty: "hard",
    rules: ["imp", "and", "or"],
  },
  {
    goal: "(A -> B) -> (C -> D) -> (A | C) -> (B | D)",
    hypotheses: [],
    difficulty: "hard",
    rules: ["imp", "or"],
  },
  {
    goal: "!(A -> B) -> A",
    hypotheses: [],
    difficulty: "hard",
    rules: ["imp", "bot", "raa"],
  },
  {
    goal: "!(A & B)",
    hypotheses: ["!A | !B"],
    difficulty: "hard",
    rules: ["and", "or", "neg"],
  },
  {
    goal: "!A & !B",
    hypotheses: ["!(A | B)"],
    difficulty: "hard",
    rules: ["and", "or", "neg"],
  },
  {
    goal: "!(A | B)",
    hypotheses: ["!A & !B"],
    difficulty: "hard",
    rules: ["and", "or", "neg"],
  },
  {
    goal: "!A | !B",
    hypotheses: ["!(A & B)"],
    difficulty: "hard",
    rules: ["and", "or", "neg", "te"],
  },

  // First-order logic
  {
    goal: "P(a)",
    hypotheses: ["forall x. P(x)"],
    difficulty: "easy",
    rules: ["forall"],
  },
  {
    goal: "P(f(a))",
    hypotheses: ["forall x. P(x)"],
    difficulty: "easy",
    rules: ["forall"],
  },
  {
    goal: "exists x. P(x)",
    hypotheses: ["P(a)"],
    difficulty: "easy",
    rules: ["exists"],
  },
  {
    goal: "forall x. (P(x) -> P(x))",
    hypotheses: [],
    difficulty: "easy",
    rules: ["forall", "imp"],
  },
  {
    goal: "Q(a)",
    hypotheses: ["forall x. (P(x) -> Q(x))", "P(a)"],
    difficulty: "easy",
    rules: ["forall", "imp"],
  },
  {
    goal: "b = a",
    hypotheses: ["forall x y. (x = y -> y = x)", "a = b"],
    difficulty: "medium",
    rules: ["forall", "imp"],
  },
  {
    goal: "exists x. P(x)",
    hypotheses: ["forall x. P(x)"],
    difficulty: "medium",
    rules: ["forall", "exists"],
  },
  {
    goal: "forall y. forall x. R(x, y)",
    hypotheses: ["forall x. forall y. R(x, y)"],
    difficulty: "medium",
    rules: ["forall"],
  },
  {
    goal: "forall x. Q(x)",
    hypotheses: ["forall x. (P(x) -> Q(x))", "forall x. P(x)"],
    difficulty: "medium",
    rules: ["forall", "imp"],
  },
  {
    goal: "(forall x. (P(x) & Q(x))) -> ((forall x. P(x)) & (forall x. Q(x)))",
    hypotheses: [],
    difficulty: "medium",
    rules: ["forall", "imp", "and"],
  },
  {
    goal: "((forall x. P(x)) & (forall x. Q(x))) -> forall x. (P(x) & Q(x))",
    hypotheses: [],
    difficulty: "medium",
    rules: ["forall", "imp", "and"],
  },
  {
    goal: "exists x. Q(x)",
    hypotheses: ["forall x. (P(x) -> Q(x))", "exists x. P(x)"],
    difficulty: "medium",
    rules: ["forall", "exists", "imp"],
  },
  {
    goal: "(exists x. P(x)) & (exists x. Q(x))",
    hypotheses: ["exists x. (P(x) & Q(x))"],
    difficulty: "medium",
    rules: ["exists", "and"],
  },
  {
    goal: "forall y. exists x. R(x, y)",
    hypotheses: ["exists x. forall y. R(x, y)"],
    difficulty: "medium",
    rules: ["forall", "exists"],
  },
  {
    goal: "forall x. !P(x)",
    hypotheses: ["!(exists x. P(x))"],
    difficulty: "medium",
    rules: ["forall", "exists", "neg"],
  },
  {
    goal: "!(exists x. P(x))",
    hypotheses: ["forall x. !P(x)"],
    difficulty: "medium",
    rules: ["forall", "exists", "neg"],
  },
  {
    goal: "!(forall x. P(x))",
    hypotheses: ["exists x. !P(x)"],
    difficulty: "medium",
    rules: ["forall", "exists", "neg"],
  },
  {
    goal: "(exists x. P(x)) | (exists x. Q(x))",
    hypotheses: ["exists x. (P(x) | Q(x))"],
    difficulty: "hard",
    rules: ["exists", "or"],
  },
  {
    goal: "exists x. (P(x) | Q(x))",
    hypotheses: ["(exists x. P(x)) | (exists x. Q(x))"],
    difficulty: "hard",
    rules: ["exists", "or"],
  },
  {
    goal: "forall x. (A -> P(x))",
    hypotheses: ["A -> forall x. P(x)"],
    difficulty: "hard",
    rules: ["forall", "imp"],
  },
  {
    goal: "exists x. !P(x)",
    hypotheses: ["!(forall x. P(x))"],
    difficulty: "hard",
    rules: ["forall", "exists", "neg", "raa"],
  },
  {
    goal: "exists x. (P(x) -> forall y. P(y))",
    hypotheses: [],
    difficulty: "hard",
    rules: ["forall", "exists", "imp", "neg", "raa"],
  },
];

export function parseExercise(exercise: Exercise): ParsedExercise {
  return {
    ...exercise,
    goalFormula: FormulaParser.parse(exercise.goal),
    hypothesesFormulas: exercise.hypotheses.map((h) => FormulaParser.parse(h)),
  };
}

export function getExerciseKey(exercise: Exercise): string {
  return [
    exercise.goal,
    exercise.hypotheses.join("|"),
    exercise.difficulty,
    exercise.rules.join("|"),
  ].join("::");
}
