export type Stage = 'wake' | 'analyze' | 'cook' | 'wrap'

export type Crab = {
  stage?: Stage
  id: string
  name: string
  outfit: string
  task: string
  startedAt: number
  endedAt?: number
  state: 'running' | 'done' | 'failed'
}

// The agents used most on this PC, and which are working now (drawn as the bench of sleeping crabs by task-progress).
export type Bench = { favs: Array<{ name: string; outfit: string; uses: number }>; busy: string[] }

declare module 'claude-code' {
  interface PluginState {
    'agent-crabs': { crabs: Record<string, Record<string, Crab>>; tick: number; bench: Record<string, Bench> }
  }
}
