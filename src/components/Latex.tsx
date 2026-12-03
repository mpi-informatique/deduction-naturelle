// MathJax rendering component

import React from "react";
import { MathJax } from "better-react-mathjax";

interface LatexProps {
  math: string;
  inline?: boolean;
  className?: string;
}

export const Latex: React.FC<LatexProps> = ({
  math,
  inline = true,
  className = "",
}) => {
  if (!math) return null;

  // Convert the formula before inserting it, since its proof node may be deleted.
  return (
    <MathJax key={math} className={className} inline={inline} text={math} renderMode="pre" typesettingOptions={{ fn: "tex2chtmlPromise" }} />
  );
};
