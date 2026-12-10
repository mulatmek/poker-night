export type Role = 'admin' | 'viewer'
export type Method = 'CASH' | 'SETTLE_LATER'
export type Status = 'ACTIVE' | 'EXPIRED' | 'COMPLETED'
export type Session = { game_id: string; token: string; role: Role }

export type Purchase = {
  id: string
  amount: number
  method: Method
  created_at: string
  updated_at: string
}

export type Player = {
  id: string
  name: string
  display_name: string
  status: 'ACTIVE' | 'EXITED'
  exited_at: string | null
  purchases: Purchase[]
  purchased: number
  cash: number
  deferred: number
  buy_ins: number
  final: number | null
  profit: number | null
  balance: number | null
}

export type Transfer = { source: string | null; recipient: string; amount: number }

export type Game = {
  id: string
  name: string
  role: Role
  status: Status
  version: number
  buy_in: number
  expires_at: string
  completed_at: string | null
  admin_player_id: string | null
  admin_handoff: { recipient_id: string; expires_at: string } | null
  players: Player[]
  draft: Record<string, number>
  totals: { purchased: number; cash: number; deferred: number; final: number; difference: number }
  balanced: boolean
  missing: string[]
  transfers: Transfer[]
}
