"use client";

import { Component, createRef, type ComponentProps } from "react";
import { cursorIn } from "@/lib/bid-room/notes";

type Before = { text: string; from: number; to: number } | null;

/**
 * The notes box. Lines from another screen can come in while they are typing
 * here, and the browser then puts the cursor at the very end: it goes back to
 * the same letter of the same line. A class, because only a class gets to see
 * the box just before React changes it.
 */
export class NotesBox extends Component<ComponentProps<"textarea">> {
  private box = createRef<HTMLTextAreaElement>();

  getSnapshotBeforeUpdate(): Before {
    const el = this.box.current;
    return el && document.activeElement === el ? { text: el.value, from: el.selectionStart, to: el.selectionEnd } : null;
  }

  componentDidUpdate(_props: unknown, _state: unknown, was?: Before) {
    const el = this.box.current;
    if (el && was && el.value !== was.text) el.setSelectionRange(cursorIn(el.value, was.text, was.from), cursorIn(el.value, was.text, was.to));
  }

  render() {
    return <textarea ref={this.box} {...this.props} />;
  }
}
