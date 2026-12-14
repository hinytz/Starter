import type { Api } from '../../shared/types'

declare global {
  interface Window {
    starter: Api
  }
}

export const api = window.starter
