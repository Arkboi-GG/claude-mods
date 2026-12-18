// The reply rules. One line each, written in the voice of an instruction to Claude. Panos and Amelie add them one at a
// time, each born from a "delta" said after a real reply. Bump the plugin version whenever this list changes.
export const RULES: string[] = [
  "After finishing a task, reply in one or two short sentences: what you did, and anything the user must do next. Don't repeat the request or list your steps.",
]
