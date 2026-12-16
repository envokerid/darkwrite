/** Whether the main pointer is a mouse or a trackpad. On touch screens a
 * long press opens a row's menu and a swipe scrolls, so rows aren't dragged. */
export const hasFinePointer = () =>
  window.matchMedia?.("(pointer: fine)").matches ?? true;
