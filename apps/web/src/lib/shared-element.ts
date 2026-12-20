"use client";

export function prepareSharedElement(key: string) {
  const selector = CSS.escape(key);
  const source = document.querySelector<HTMLElement>(`[data-shared-source="${selector}"]`);
  if (!source) return;

  const name = `shared-${Array.from(key, (character) => character.codePointAt(0)!.toString(16)).join("-")}`;
  let element: HTMLElement | undefined;
  let original = "";

  function clear() {
    if (element) element.style.viewTransitionName = original;
    element = undefined;
  }

  function mark(target: HTMLElement) {
    element = target;
    original = target.style.viewTransitionName;
    target.style.viewTransitionName = name;
  }

  mark(source);
  return {
    clear,
    destination() {
      const destination = document.querySelector<HTMLElement>(`[data-shared-destination="${selector}"]`);
      if (!destination) return false;
      clear();
      mark(destination);
      return true;
    },
  };
}
