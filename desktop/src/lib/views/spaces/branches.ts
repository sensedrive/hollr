// The branch behind a row in the Spaces sidebar – shown only where it says something (Martin: „dezent“):
// a worktree's unless its name already says it, a main checkout's while you are in it or when it left the default
// branch, a session's only when its folder sits on another checkout than its space (every session of one checkout
// shares it).
import type { FullSpace } from "./spaces";

/** the server sends "?" when git could not tell */
const known = (sp: FullSpace | undefined) => (sp?.git?.branch && sp.git.branch !== "?" ? sp.git.branch : undefined);

/** the branch says no more than the name: the name is the branch, the branch without its type prefix
 *  (feature/TENDR-1-a → TENDR-1-a) or the branch with „/“ as „-“ (feature/playr → feature-playr) */
const namedLike = (branch: string, label: string) => {
  const b = branch.toLowerCase();
  const l = label.toLowerCase();
  return b === l || b.slice(b.lastIndexOf("/") + 1) === l || b.replace(/\//g, "-") === l;
};

/** a space's own row: worktrees (`nested`) unless their name says the branch; main checkouts while `here` or off main */
export function spaceBranch(sp: FullSpace, nested: boolean, here: boolean): string | undefined {
  const b = known(sp);
  if (!b) return undefined;
  if (nested) return namedLike(b, sp.label) ? undefined : b;
  return here || !["main", "master", "develop"].includes(b) ? b : undefined;
}

/** the branch of the checkout holding `cwd`: the space whose root is its longest folder prefix */
export function checkoutBranch(spaces: FullSpace[], cwd: string): string | undefined {
  let best: FullSpace | undefined;
  for (const s of spaces) {
    const root = s.root.replace(/\/+$/, "");
    if (!root || (cwd !== root && !cwd.startsWith(`${root}/`))) continue;
    if (!best || root.length > best.root.replace(/\/+$/, "").length) best = s;
  }
  return known(best);
}

/** a session row: only when its checkout's branch differs from its space's (shown on the space row above) */
export function sessionBranch(spaces: FullSpace[], sp: FullSpace, cwd: string): string | undefined {
  const b = checkoutBranch(spaces, cwd);
  return b && b !== known(sp) ? b : undefined;
}
