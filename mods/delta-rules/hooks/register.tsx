import type { Register } from 'claude-code'

import { RULES } from './rules'

// Added to the system prompt of every session: the rules, then what "delta" means.
function section(): string {
  const parts: string[] = []
  if (RULES.length > 0) {
    parts.push('How to reply (house rules, always follow them):\n' + RULES.map(r => `- ${r}`).join('\n'))
  }
  parts.push(
    'If the user sends just the word "delta" after one of your replies, they mean that reply was not what they wanted. ' +
      'Do not defend it or redo the work. Ask one short question about what they would have wanted instead, then say in one ' +
      'line the rule you would write for it, and tell them to bring that rule to the Mod development session.',
  )
  return parts.join('\n\n')
}

export const register: Register = (on) => {
  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    return { sections: [...r.sections, { id: 'delta-rules:rules', text: section(), scope: 'session' as const }] }
  })
}
