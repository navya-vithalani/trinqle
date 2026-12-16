import React from 'react'
import { PlaceholderScreen } from '../components/PlaceholderScreen'

interface ExploreScreenProps {
  onBack?: () => void
}

export const ExploreScreen: React.FC<ExploreScreenProps> = ({ onBack }) => (
  <PlaceholderScreen
    title="Explore"
    phase={5}
    description="Manual metric comparisons and lagged scatter exploration arrive in Phase 5."
    onBack={onBack}
  />
)
