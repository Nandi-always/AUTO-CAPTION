export type Project = {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  status: 'Draft' | 'Ready'
  accent: string
}
export type Preset = { id: string; name: string; description: string; color: string }