// First-order terms: variables, constants and function applications.
//
// A bare identifier is a variable (x, y, a…). A constant is a function symbol
// of arity 0: numbers (0, 1, 2…) or a name followed by empty parentheses (c()).
// The infix symbols + and * are binary function symbols.

export type TermKind = "var" | "fun";

const INFIX_PRECEDENCE: Record<string, number> = {
  "+": 1,
  "*": 2,
};

const isNumeral = (name: string): boolean => /^[0-9]+$/.test(name);

// x1 → x_{1}, x' → x', succ → \mathrm{succ}
export const identifierToLatex = (name: string): string => {
  const match = /^([A-Za-z_]+?)([0-9]*)('*)$/.exec(name);
  if (!match) {
    return name;
  }
  const [, base, digits, primes] = match;
  const baseLatex = base.length > 1 ? `\\mathrm{${base}}` : base;
  return `${baseLatex}${digits ? `_{${digits}}` : ""}${primes}`;
};

export class Term {
  private constructor(
    public readonly kind: TermKind,
    public readonly name: string,
    public readonly args: readonly Term[],
  ) {}

  static var(name: string): Term {
    return new Term("var", name, []);
  }

  static fun(name: string, args: Term[] = []): Term {
    return new Term("fun", name, args);
  }

  get isVariable(): boolean {
    return this.kind === "var";
  }

  variables(acc: Set<string> = new Set()): Set<string> {
    if (this.kind === "var") {
      acc.add(this.name);
    } else {
      this.args.forEach((arg) => arg.variables(acc));
    }
    return acc;
  }

  hasVariable(name: string): boolean {
    if (this.kind === "var") {
      return this.name === name;
    }
    return this.args.some((arg) => arg.hasVariable(name));
  }

  substitute(map: ReadonlyMap<string, Term>): Term {
    if (this.kind === "var") {
      return map.get(this.name) ?? this;
    }
    if (this.args.length === 0) {
      return this;
    }
    return Term.fun(
      this.name,
      this.args.map((arg) => arg.substitute(map)),
    );
  }

  equals(other: Term | null | undefined): boolean {
    if (!other || this.kind !== other.kind || this.name !== other.name) {
      return false;
    }
    return (
      this.args.length === other.args.length &&
      this.args.every((arg, index) => arg.equals(other.args[index]))
    );
  }

  /** Every subterm, this term included. */
  subterms(acc: Term[] = []): Term[] {
    acc.push(this);
    this.args.forEach((arg) => arg.subterms(acc));
    return acc;
  }

  // ASCII form, accepted back by the parser.
  toString(): string {
    if (this.kind === "var") {
      return this.name;
    }
    if (this.name in INFIX_PRECEDENCE && this.args.length === 2) {
      return `(${this.args[0].toString()} ${this.name} ${this.args[1].toString()})`;
    }
    if (this.args.length === 0) {
      return isNumeral(this.name) ? this.name : `${this.name}()`;
    }
    return `${this.name}(${this.args.map((arg) => arg.toString()).join(", ")})`;
  }

  toLatex(): string {
    return this.render(0, true);
  }

  // Readable form with few parentheses, accepted back by the parser
  // (used to insert and copy formulas).
  toText(): string {
    return this.render(0, false);
  }

  private render(parentPrecedence: number, latex: boolean): string {
    if (this.kind === "var") {
      return latex ? identifierToLatex(this.name) : this.name;
    }

    const infixPrecedence = INFIX_PRECEDENCE[this.name];
    if (infixPrecedence !== undefined && this.args.length === 2) {
      const operator =
        this.name === "*" ? (latex ? "\\times" : "×") : this.name;
      // Left-associative: a right operand of equal precedence needs parentheses.
      const result = `${this.args[0].render(infixPrecedence, latex)} ${operator} ${this.args[1].render(infixPrecedence + 1, latex)}`;
      return infixPrecedence < parentPrecedence ? `(${result})` : result;
    }

    if (this.args.length === 0) {
      if (isNumeral(this.name)) {
        return this.name;
      }
      // Without parentheses, a bare name would be read back as a variable.
      return latex ? identifierToLatex(this.name) : `${this.name}()`;
    }

    const symbol = latex ? identifierToLatex(this.name) : this.name;
    return `${symbol}(${this.args.map((arg) => arg.render(0, latex)).join(", ")})`;
  }
}

/**
 * Returns a variable name built from `base` that is not in `avoid`
 * (x → x1, x2…). Used to rename bound variables and pick eigenvariables.
 */
export const freshVariable = (
  base: string,
  avoid: ReadonlySet<string>,
): string => {
  if (!avoid.has(base)) {
    return base;
  }
  const stem = base.replace(/[0-9']+$/, "") || "x";
  for (let index = 1; ; index += 1) {
    const candidate = `${stem}${index}`;
    if (!avoid.has(candidate)) {
      return candidate;
    }
  }
};
