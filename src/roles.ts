import { createContext, useContext } from 'react'

export type Role = 'none' | 'teammember' | 'mentor'

export const ROLES: Role[] = ['none', 'teammember', 'mentor']

export const ROLE_LABELS: Record<Role, string> = {
  none: 'Nothing',
  teammember: 'Team member',
  mentor: 'Mentor',
}

export const RoleContext = createContext<Role>('none')

export const useRole = () => useContext(RoleContext)

export const canSeeBirthdays = (r: Role) => r === 'teammember' || r === 'mentor'
export const canManageUsers = (r: Role) => r === 'mentor'
