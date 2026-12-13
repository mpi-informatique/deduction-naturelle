// Formula representation and parsing for propositional and first-order logic

import { Term, freshVariable, identifierToLatex } from "./terms";

export type FormulaType =
  | "var"
  | "pred"
  | "and"
  | "or"
  | "imp"
  | "neg"
  | "bot"
  | "forall"
  | "exists";

export type QuantifierType = Extract<FormulaType, "forall" | "exists">;

const EQUALITY = "=";

const FORMULA_PRECEDENCE: Record<FormulaType, number> = {
  var: 100,
  pred: 100,
  bot: 100,
  neg: 90,
  and: 70,
  or: 60,
  imp: 50,
  // A quantifier's scope extends as far right as possible: it is wrapped in
  // parentheses whenever something follows it (see renderLatex).
  forall: 100,
  exists: 100,
};

// Equality is written infix, so it binds less tightly than negation.
const EQUALITY_PRECEDENCE = 80;

const precedenceOf = (formula: Formula): number =>
  formula.isEquality ? EQUALITY_PRECEDENCE : FORMULA_PRECEDENCE[formula.type];

export class Formula {
  constructor(
    public readonly type: FormulaType,
    public readonly args: (Formula | string)[] = [],
    // Arguments of a predicate (type "pred").
    public readonly terms: readonly Term[] = [],
  ) {}

  static var(name: string): Formula {
    return new Formula("var", [name]);
  }

  /** Atomic formula p(t1, …, tn); with no argument it is a propositional variable. */
  static pred(name: string, terms: Term[]): Formula {
    return terms.length === 0
      ? Formula.var(name)
      : new Formula("pred", [name], terms);
  }

  static equality(left: Term, right: Term): Formula {
    return new Formula("pred", [EQUALITY], [left, right]);
  }

  static and(left: Formula, right: Formula): Formula {
    return new Formula("and", [left, right]);
  }

  static or(left: Formula, right: Formula): Formula {
    return new Formula("or", [left, right]);
  }

  static imp(left: Formula, right: Formula): Formula {
    return new Formula("imp", [left, right]);
  }

  static neg(inner: Formula): Formula {
    return new Formula("neg", [inner]);
  }

  static bot(): Formula {
    return new Formula("bot");
  }

  static forall(variable: string, body: Formula): Formula {
    return new Formula("forall", [variable, body]);
  }

  static exists(variable: string, body: Formula): Formula {
    return new Formula("exists", [variable, body]);
  }

  static quantifier(
    type: QuantifierType,
    variable: string,
    body: Formula,
  ): Formula {
    return new Formula(type, [variable, body]);
  }

  get left(): Formula {
    if (this.type === "and" || this.type === "or" || this.type === "imp") {
      return this.args[0] as Formula;
    }
    throw new Error(`Formula type ${this.type} has no left operand`);
  }

  get right(): Formula {
    if (this.type === "and" || this.type === "or" || this.type === "imp") {
      return this.args[1] as Formula;
    }
    throw new Error(`Formula type ${this.type} has no right operand`);
  }

  get inner(): Formula {
    if (this.type === "neg") {
      return this.args[0] as Formula;
    }
    throw new Error(`Formula type ${this.type} has no inner operand`);
  }

  get name(): string {
    if (this.type === "var" || this.type === "pred") {
      return this.args[0] as string;
    }
    throw new Error(`Formula type ${this.type} is not atomic`);
  }

  get isQuantifier(): boolean {
    return this.type === "forall" || this.type === "exists";
  }

  /** The variable bound by a quantifier. */
  get variable(): string {
    if (this.isQuantifier) {
      return this.args[0] as string;
    }
    throw new Error(`Formula type ${this.type} is not quantified`);
  }

  /** The scope of a quantifier. */
  get body(): Formula {
    if (this.isQuantifier) {
      return this.args[1] as Formula;
    }
    throw new Error(`Formula type ${this.type} is not quantified`);
  }

  get isEquality(): boolean {
    return (
      this.type === "pred" &&
      this.args[0] === EQUALITY &&
      this.terms.length === 2
    );
  }

  /** True when the formula uses predicates with arguments or quantifiers. */
  get isFirstOrder(): boolean {
    switch (this.type) {
      case "pred":
      case "forall":
      case "exists":
        return true;
      case "neg":
        return this.inner.isFirstOrder;
      case "and":
      case "or":
      case "imp":
        return this.left.isFirstOrder || this.right.isFirstOrder;
      default:
        return false;
    }
  }

  // ASCII form, accepted back by FormulaParser.
  toString(): string {
    switch (this.type) {
      case "var":
        return this.name;
      case "pred":
        return this.isEquality
          ? `${this.terms[0].toString()} = ${this.terms[1].toString()}`
          : `${this.name}(${this.terms.map((term) => term.toString()).join(", ")})`;
      case "and":
        return `(${this.left.toString()} & ${this.right.toString()})`;
      case "or":
        return `(${this.left.toString()} | ${this.right.toString()})`;
      case "imp":
        return `(${this.left.toString()} -> ${this.right.toString()})`;
      case "neg":
        return `!${this.inner.toString()}`;
      case "bot":
        return "0";
      case "forall":
        return `(forall ${this.variable}. ${this.body.toString()})`;
      case "exists":
        return `(exists ${this.variable}. ${this.body.toString()})`;
      default:
        return "?";
    }
  }

  toLatex(): string {
    return formulaToLatex(this);
  }

  // Readable form accepted back by the parser, e.g. ∀x. (P(x) → Q(x)).
  toText(): string {
    return formulaToText(this);
  }

  /** Equality up to renaming of bound variables (α-equivalence). */
  equals(other: Formula | null | undefined): boolean {
    return !!other && alphaEqual(this, other, [], []);
  }

  clone(): Formula {
    switch (this.type) {
      case "var":
        return Formula.var(this.name);
      case "pred":
        return new Formula("pred", [this.name], this.terms);
      case "bot":
        return Formula.bot();
      case "neg":
        return Formula.neg(this.inner.clone());
      case "and":
        return Formula.and(this.left.clone(), this.right.clone());
      case "or":
        return Formula.or(this.left.clone(), this.right.clone());
      case "imp":
        return Formula.imp(this.left.clone(), this.right.clone());
      case "forall":
      case "exists":
        return Formula.quantifier(this.type, this.variable, this.body.clone());
      default:
        throw new Error("Unknown formula type");
    }
  }

  freeVariables(acc: Set<string> = new Set()): Set<string> {
    switch (this.type) {
      case "pred":
        this.terms.forEach((term) => term.variables(acc));
        break;
      case "neg":
        this.inner.freeVariables(acc);
        break;
      case "and":
      case "or":
      case "imp":
        this.left.freeVariables(acc);
        this.right.freeVariables(acc);
        break;
      case "forall":
      case "exists": {
        const bodyVariables = this.body.freeVariables();
        bodyVariables.delete(this.variable);
        bodyVariables.forEach((variable) => acc.add(variable));
        break;
      }
      default:
        break;
    }
    return acc;
  }

  hasFreeVariable(name: string): boolean {
    switch (this.type) {
      case "pred":
        return this.terms.some((term) => term.hasVariable(name));
      case "neg":
        return this.inner.hasFreeVariable(name);
      case "and":
      case "or":
      case "imp":
        return (
          this.left.hasFreeVariable(name) || this.right.hasFreeVariable(name)
        );
      case "forall":
      case "exists":
        return this.variable !== name && this.body.hasFreeVariable(name);
      default:
        return false;
    }
  }

  /**
   * Simultaneous substitution of free occurrences, φ[t1/x1, …, tn/xn].
   * Bound variables that would capture a variable of some ti are renamed
   * first, as in the course (Définition 5.64).
   */
  substitute(map: ReadonlyMap<string, Term>): Formula {
    if (map.size === 0) {
      return this;
    }

    switch (this.type) {
      case "pred":
        return new Formula(
          "pred",
          [this.name],
          this.terms.map((term) => term.substitute(map)),
        );
      case "neg":
        return Formula.neg(this.inner.substitute(map));
      case "and":
      case "or":
      case "imp":
        return new Formula(this.type, [
          this.left.substitute(map),
          this.right.substitute(map),
        ]);
      case "forall":
      case "exists": {
        const innerMap = new Map<string, Term>();
        map.forEach((term, variable) => {
          if (variable !== this.variable && this.body.hasFreeVariable(variable)) {
            innerMap.set(variable, term);
          }
        });
        if (innerMap.size === 0) {
          return this;
        }

        const incomingVariables = new Set<string>();
        innerMap.forEach((term) => term.variables(incomingVariables));

        let variable = this.variable;
        let body = this.body;
        if (incomingVariables.has(variable)) {
          const avoid = new Set([
            ...incomingVariables,
            ...body.freeVariables(),
            ...innerMap.keys(),
          ]);
          const renamed = freshVariable(variable, avoid);
          body = body.substitute(new Map([[variable, Term.var(renamed)]]));
          variable = renamed;
        }

        return Formula.quantifier(this.type, variable, body.substitute(innerMap));
      }
      default:
        return this;
    }
  }

  /** φ[t/x] */
  substituteVariable(variable: string, term: Term): Formula {
    return this.substitute(new Map([[variable, term]]));
  }

  /** Every subformula, this formula included. */
  subformulas(acc: Formula[] = []): Formula[] {
    acc.push(this);
    switch (this.type) {
      case "neg":
        this.inner.subformulas(acc);
        break;
      case "and":
      case "or":
      case "imp":
        this.left.subformulas(acc);
        this.right.subformulas(acc);
        break;
      case "forall":
      case "exists":
        this.body.subformulas(acc);
        break;
      default:
        break;
    }
    return acc;
  }

  /** Every term occurring in an atomic subformula, subterms included. */
  subterms(acc: Term[] = []): Term[] {
    this.subformulas().forEach((formula) => {
      if (formula.type === "pred") {
        formula.terms.forEach((term) => term.subterms(acc));
      }
    });
    return acc;
  }
}

export const isExcludedMiddleFormula = (formula: Formula): boolean => {
  if (formula.type !== "or") {
    return false;
  }

  const { left, right } = formula;

  return (
    (right.type === "neg" && left.equals(right.inner)) ||
    (left.type === "neg" && right.equals(left.inner))
  );
};

export const freeVariablesOf = (formulas: readonly Formula[]): Set<string> => {
  const acc = new Set<string>();
  formulas.forEach((formula) => formula.freeVariables(acc));
  return acc;
};

// ---------------------------------------------------------------------------
// α-equivalence and matching

type Binders = string[];

const boundIndex = (binders: Binders, name: string): number =>
  binders.lastIndexOf(name);

const termsAlphaEqual = (
  left: Term,
  right: Term,
  leftBinders: Binders,
  rightBinders: Binders,
): boolean => {
  if (left.kind !== right.kind) {
    return false;
  }
  if (left.kind === "var") {
    const leftIndex = boundIndex(leftBinders, left.name);
    const rightIndex = boundIndex(rightBinders, right.name);
    return leftIndex === rightIndex && (leftIndex >= 0 || left.name === right.name);
  }
  return (
    left.name === right.name &&
    left.args.length === right.args.length &&
    left.args.every((arg, index) =>
      termsAlphaEqual(arg, right.args[index], leftBinders, rightBinders),
    )
  );
};

type TermComparator = (
  left: Term,
  right: Term,
  leftBinders: Binders,
  rightBinders: Binders,
) => boolean;

const compareFormulas = (
  left: Formula,
  right: Formula,
  leftBinders: Binders,
  rightBinders: Binders,
  compareTerms: TermComparator,
): boolean => {
  if (left.type !== right.type) {
    return false;
  }

  switch (left.type) {
    case "var":
      return left.name === right.name;
    case "bot":
      return true;
    case "pred":
      return (
        left.name === right.name &&
        left.terms.length === right.terms.length &&
        left.terms.every((term, index) =>
          compareTerms(term, right.terms[index], leftBinders, rightBinders),
        )
      );
    case "neg":
      return compareFormulas(
        left.inner,
        right.inner,
        leftBinders,
        rightBinders,
        compareTerms,
      );
    case "forall":
    case "exists": {
      leftBinders.push(left.variable);
      rightBinders.push(right.variable);
      try {
        return compareFormulas(
          left.body,
          right.body,
          leftBinders,
          rightBinders,
          compareTerms,
        );
      } finally {
        leftBinders.pop();
        rightBinders.pop();
      }
    }
    default:
      return (
        compareFormulas(left.left, right.left, leftBinders, rightBinders, compareTerms) &&
        compareFormulas(left.right, right.right, leftBinders, rightBinders, compareTerms)
      );
  }
};

const alphaEqual = (
  left: Formula,
  right: Formula,
  leftBinders: Binders,
  rightBinders: Binders,
): boolean =>
  compareFormulas(left, right, leftBinders, rightBinders, termsAlphaEqual);

/**
 * First-order matching: finds a substitution σ of the free variables
 * `patternVariables` of `pattern` such that pattern σ ≡α target, without
 * capturing any variable. Returns null when there is none.
 */
export const matchFormula = (
  pattern: Formula,
  target: Formula,
  patternVariables: ReadonlySet<string>,
): Map<string, Term> | null => {
  const substitution = new Map<string, Term>();

  const matchTerms: TermComparator = (
    patternTerm,
    targetTerm,
    patternBinders,
    targetBinders,
  ) => {
    if (patternTerm.kind === "var") {
      const patternIndex = boundIndex(patternBinders, patternTerm.name);
      if (patternIndex >= 0 || !patternVariables.has(patternTerm.name)) {
        return termsAlphaEqual(patternTerm, targetTerm, patternBinders, targetBinders);
      }

      // The instance must not contain variables bound at this position.
      for (const variable of targetTerm.variables()) {
        if (boundIndex(targetBinders, variable) >= 0) {
          return false;
        }
      }

      const previous = substitution.get(patternTerm.name);
      if (previous) {
        return previous.equals(targetTerm);
      }
      substitution.set(patternTerm.name, targetTerm);
      return true;
    }

    return (
      targetTerm.kind === "fun" &&
      patternTerm.name === targetTerm.name &&
      patternTerm.args.length === targetTerm.args.length &&
      patternTerm.args.every((arg, index) =>
        matchTerms(arg, targetTerm.args[index], patternBinders, targetBinders),
      )
    );
  };

  if (!compareFormulas(pattern, target, [], [], matchTerms)) {
    return null;
  }

  return pattern.substitute(substitution).equals(target) ? substitution : null;
};

/**
 * For a quantified formula Qx.φ, finds a term t with φ[t/x] ≡α target.
 * When x is not free in φ, any term works and x itself is returned.
 */
export const findInstanceTerm = (
  quantified: Formula,
  target: Formula,
): Term | null => {
  const substitution = matchFormula(
    quantified.body,
    target,
    new Set([quantified.variable]),
  );
  if (!substitution) {
    return null;
  }
  return substitution.get(quantified.variable) ?? Term.var(quantified.variable);
};

/**
 * Returns `formula` instantiated so that its part `part` becomes `target`,
 * the free variables of `formula` acting as unknowns. Without free variables
 * this is `formula` itself when `part` equals `target`.
 */
export const instantiateForPart = (
  formula: Formula,
  part: Formula,
  target: Formula,
): Formula | null => {
  if (part.equals(target)) {
    return formula;
  }
  const substitution = matchFormula(part, target, formula.freeVariables());
  return substitution ? formula.substitute(substitution) : null;
};

/**
 * A universal formula ∀x.φ, instantiated on its free variables if needed, of
 * which `goal` is an instance φ[t/x].
 */
export const instantiateUniversal = (
  universal: Formula,
  goal: Formula,
): Formula | null => {
  if (findInstanceTerm(universal, goal)) {
    return universal;
  }
  const unknowns = universal.freeVariables();
  if (unknowns.size === 0) {
    return null;
  }
  unknowns.add(universal.variable);
  const substitution = matchFormula(universal.body, goal, unknowns);
  if (!substitution) {
    return null;
  }
  substitution.delete(universal.variable);
  const instance = universal.substitute(substitution);
  return findInstanceTerm(instance, goal) ? instance : null;
};

// ---------------------------------------------------------------------------
// Rendering

interface FormulaSyntax {
  bot: string;
  neg: string;
  and: string;
  or: string;
  imp: string;
  forall: string;
  exists: string;
  // Between the bound variable and the scope.
  dot: string;
  identifier: (name: string) => string;
  term: (term: Term) => string;
}

const LATEX_SYNTAX: FormulaSyntax = {
  bot: "\\bot",
  neg: "\\neg ",
  and: " \\land ",
  or: " \\lor ",
  imp: " \\to ",
  forall: "\\forall ",
  exists: "\\exists ",
  dot: ".\\, ",
  identifier: identifierToLatex,
  term: (term) => term.toLatex(),
};

const TEXT_SYNTAX: FormulaSyntax = {
  bot: "⊥",
  neg: "¬",
  and: " ∧ ",
  or: " ∨ ",
  imp: " → ",
  forall: "∀",
  exists: "∃",
  dot: ". ",
  identifier: (name) => name,
  term: (term) => term.toText(),
};

const renderFormula = (
  formula: Formula,
  syntax: FormulaSyntax,
  override?: (formula: Formula) => string | null,
): string => {
  // `followed` is true when something is written right after the formula at
  // the same level, in which case a quantifier must be parenthesized.
  const render = (
    current: Formula,
    parentPrecedence: number,
    followed: boolean,
  ): string => {
    const replaced = override?.(current);
    if (replaced) {
      return replaced;
    }

    const precedence = precedenceOf(current);
    const needsParentheses = precedence < parentPrecedence;
    const innerFollowed = needsParentheses ? false : followed;
    let result: string;

    switch (current.type) {
      case "var":
        result = current.name;
        break;
      case "pred":
        result = current.isEquality
          ? `${syntax.term(current.terms[0])} = ${syntax.term(current.terms[1])}`
          : `${syntax.identifier(current.name)}(${current.terms.map(syntax.term).join(", ")})`;
        break;
      case "bot":
        result = syntax.bot;
        break;
      case "neg":
        result = `${syntax.neg}${render(current.inner, precedence, innerFollowed)}`;
        break;
      case "and":
        result = `${render(current.left, precedence, true)}${syntax.and}${render(current.right, precedence + 1, true)}`;
        break;
      case "or":
        result = `${render(current.left, precedence, true)}${syntax.or}${render(current.right, precedence + 1, true)}`;
        break;
      case "imp":
        result = `${render(current.left, precedence + 1, true)}${syntax.imp}${render(current.right, precedence, innerFollowed)}`;
        break;
      case "forall":
      case "exists": {
        const symbol = current.type === "forall" ? syntax.forall : syntax.exists;
        // Binary connectives in the scope are parenthesized for readability:
        // ∀x. (P(x) → Q(x)), but ∀x. ¬P(x) and ∀x. ∃y. R(x, y).
        result = `${symbol}${syntax.identifier(current.variable)}${syntax.dot}${render(current.body, FORMULA_PRECEDENCE.and + 1, false)}`;
        return followed ? `(${result})` : result;
      }
      default:
        result = "?";
    }

    return needsParentheses ? `(${result})` : result;
  };

  return render(formula, 0, false);
};

/**
 * Renders a formula as LaTeX. `override` may replace any subformula by a
 * custom rendering (used for user-defined notations).
 */
export const formulaToLatex = (
  formula: Formula,
  override?: (formula: Formula) => string | null,
): string => renderFormula(formula, LATEX_SYNTAX, override);

/**
 * Renders a formula as readable text (∀x. (P(x) → Q(x))) that the parser
 * accepts back: used to insert and copy formulas.
 */
export const formulaToText = (formula: Formula): string =>
  renderFormula(formula, TEXT_SYNTAX);

// ---------------------------------------------------------------------------
// Parsing

type TokenKind = "ident" | "number" | "symbol" | "eof";

interface Token {
  kind: TokenKind;
  value: string;
  position: number;
}

// Longest symbols first.
const SYMBOLS = [
  "->",
  "=>",
  "/\\",
  "\\/",
  "→",
  "⇒",
  "∧",
  "∨",
  "¬",
  "⊥",
  "⊤",
  "∀",
  "∃",
  "&",
  "|",
  "!",
  "~",
  "-",
  "(",
  ")",
  ",",
  ".",
  "=",
  "+",
  "*",
  "×",
];

const KEYWORDS = new Set(["forall", "exists", "false", "true"]);

const isKeyword = (value: string): boolean => KEYWORDS.has(value.toLowerCase());

const tokenize = (input: string): Token[] => {
  const tokens: Token[] = [];
  let position = 0;

  while (position < input.length) {
    const char = input[position];

    if (/\s/.test(char)) {
      position += 1;
      continue;
    }

    const identifier = /^[A-Za-z_][A-Za-z0-9_]*'*/.exec(input.slice(position));
    if (identifier) {
      tokens.push({ kind: "ident", value: identifier[0], position });
      position += identifier[0].length;
      continue;
    }

    const number = /^[0-9]+/.exec(input.slice(position));
    if (number) {
      tokens.push({ kind: "number", value: number[0], position });
      position += number[0].length;
      continue;
    }

    const symbol = SYMBOLS.find((candidate) => input.startsWith(candidate, position));
    if (symbol) {
      tokens.push({ kind: "symbol", value: symbol, position });
      position += symbol.length;
      continue;
    }

    throw new Error(`Unexpected character at position ${position}: ${char}`);
  }

  tokens.push({ kind: "eof", value: "", position });
  return tokens;
};

/**
 * Splits a comma-separated list of formulas, ignoring commas nested in
 * parentheses such as the arguments of P(x, y).
 */
export const splitFormulaList = (input: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let current = "";

  for (const char of input) {
    if (char === "(") depth += 1;
    if (char === ")") depth = Math.max(0, depth - 1);
    if ((char === "," || char === "\n") && depth === 0) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  parts.push(current);

  return parts.map((part) => part.trim()).filter(Boolean);
};

/**
 * Syntax:
 *   connectives   !A  ~A  -A  ¬A   A & B   A | B   A -> B   0 (⊥)   1 (⊤)
 *   quantifiers   forall x. φ   exists x. φ   ∀x. φ   ∃x y. φ
 *                 (the scope extends as far right as possible)
 *   atoms         A   P(t1, …, tn)   t1 = t2
 *   terms         x   f(t1, …, tn)   c()   0   t1 + t2   t1 * t2
 */
export class FormulaParser {
  private readonly tokens: Token[];
  private index = 0;

  private constructor(input: string) {
    this.tokens = tokenize(input);
  }

  static parse(input: string): Formula {
    const parser = new FormulaParser(input);
    const result = parser.parseImplication();
    parser.expectEnd();
    return result;
  }

  static parseTerm(input: string): Term {
    const parser = new FormulaParser(input);
    const result = parser.parseTermExpression();
    parser.expectEnd();
    return result;
  }

  static parseVariable(input: string): string {
    const parser = new FormulaParser(input);
    const result = parser.expectVariable();
    parser.expectEnd();
    return result;
  }

  private get current(): Token {
    return this.tokens[this.index];
  }

  private fail(token: Token = this.current): never {
    throw new Error(
      `Unexpected character at position ${token.position}: ${token.value || "end of input"}`,
    );
  }

  private expectEnd(): void {
    if (this.current.kind !== "eof") {
      this.fail();
    }
  }

  private matchSymbol(...symbols: string[]): boolean {
    const token = this.current;
    if (token.kind === "symbol" && symbols.includes(token.value)) {
      this.index += 1;
      return true;
    }
    return false;
  }

  private expectSymbol(symbol: string): void {
    if (!this.matchSymbol(symbol)) {
      if (symbol === ")") {
        throw new Error("Expected closing parenthesis");
      }
      this.fail();
    }
  }

  private matchKeyword(keyword: string): boolean {
    const token = this.current;
    if (token.kind === "ident" && token.value.toLowerCase() === keyword) {
      this.index += 1;
      return true;
    }
    return false;
  }

  private isIdentifier(token: Token = this.current): boolean {
    return token.kind === "ident" && !isKeyword(token.value);
  }

  private expectVariable(): string {
    const token = this.current;
    if (!this.isIdentifier(token)) {
      this.fail(token);
    }
    this.index += 1;
    return token.value;
  }

  private parseImplication(): Formula {
    const left = this.parseOr();
    if (this.matchSymbol("->", "=>", "→", "⇒")) {
      return Formula.imp(left, this.parseImplication());
    }
    return left;
  }

  private parseOr(): Formula {
    let left = this.parseAnd();
    while (this.matchSymbol("|", "\\/", "∨")) {
      left = Formula.or(left, this.parseAnd());
    }
    return left;
  }

  private parseAnd(): Formula {
    let left = this.parseUnary();
    while (this.matchSymbol("&", "/\\", "∧")) {
      left = Formula.and(left, this.parseUnary());
    }
    return left;
  }

  private parseUnary(): Formula {
    if (this.matchSymbol("!", "~", "-", "¬")) {
      return Formula.neg(this.parseUnary());
    }
    if (this.matchSymbol("∀") || this.matchKeyword("forall")) {
      return this.parseQuantifier("forall");
    }
    if (this.matchSymbol("∃") || this.matchKeyword("exists")) {
      return this.parseQuantifier("exists");
    }
    return this.parseAtom();
  }

  private parseQuantifier(type: QuantifierType): Formula {
    const variables = [this.expectVariable()];
    const afterFirstVariable = this.index;

    // ∀x y z. φ declares several variables; the dot is then mandatory.
    while (this.isIdentifier()) {
      variables.push(this.expectVariable());
    }
    if (!this.matchSymbol(".")) {
      this.index = afterFirstVariable;
      variables.length = 1;
    }

    const body = this.parseImplication();
    return variables.reduceRight<Formula>(
      (scope, variable) => Formula.quantifier(type, variable, scope),
      body,
    );
  }

  private parseAtom(): Formula {
    const equality = this.tryParse(() => {
      const left = this.parseTermExpression();
      this.expectSymbol("=");
      return Formula.equality(left, this.parseTermExpression());
    });
    if (equality) {
      return equality;
    }

    if (this.matchSymbol("(")) {
      const formula = this.parseImplication();
      this.expectSymbol(")");
      return formula;
    }

    const token = this.current;

    if (
      this.matchSymbol("⊥") ||
      this.matchKeyword("false") ||
      (token.kind === "number" && token.value === "0")
    ) {
      if (token.kind === "number") this.index += 1;
      return Formula.bot();
    }

    if (
      this.matchSymbol("⊤") ||
      this.matchKeyword("true") ||
      (token.kind === "number" && token.value === "1")
    ) {
      if (token.kind === "number") this.index += 1;
      return Formula.neg(Formula.bot());
    }

    if (this.isIdentifier(token)) {
      this.index += 1;
      if (this.current.kind === "symbol" && this.current.value === "(") {
        return Formula.pred(token.value, this.parseTermArguments());
      }
      return Formula.var(token.value);
    }

    return this.fail(token);
  }

  private tryParse<T>(parse: () => T): T | null {
    const start = this.index;
    try {
      return parse();
    } catch {
      this.index = start;
      return null;
    }
  }

  private parseTermExpression(): Term {
    let left = this.parseTermProduct();
    while (this.matchSymbol("+")) {
      left = Term.fun("+", [left, this.parseTermProduct()]);
    }
    return left;
  }

  private parseTermProduct(): Term {
    let left = this.parseTermAtom();
    while (this.matchSymbol("*", "×")) {
      left = Term.fun("*", [left, this.parseTermAtom()]);
    }
    return left;
  }

  private parseTermAtom(): Term {
    if (this.matchSymbol("(")) {
      const term = this.parseTermExpression();
      this.expectSymbol(")");
      return term;
    }

    const token = this.current;
    if (token.kind === "number") {
      this.index += 1;
      return Term.fun(token.value);
    }

    if (this.isIdentifier(token)) {
      this.index += 1;
      if (this.current.kind === "symbol" && this.current.value === "(") {
        return Term.fun(token.value, this.parseTermArguments());
      }
      return Term.var(token.value);
    }

    return this.fail(token);
  }

  private parseTermArguments(): Term[] {
    this.expectSymbol("(");
    if (this.matchSymbol(")")) {
      return [];
    }
    const args = [this.parseTermExpression()];
    while (this.matchSymbol(",")) {
      args.push(this.parseTermExpression());
    }
    this.expectSymbol(")");
    return args;
  }
}
