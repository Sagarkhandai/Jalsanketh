import React from 'react';
import {
  ForecastContextMode,
  HistoricalEvent,
  HistoricalSourceMode,
  MonitoringLocation,
  PublicAdvisory,
  ReservoirResource,
  ScenarioParams,
  WorkspaceView,
} from '../types/hydromet';
import { FloodSusceptibilityView } from './views/FloodSusceptibilityView';
import { HistoricalAnalyticsView } from './views/HistoricalAnalyticsView';
import { ModelPerformanceView } from './views/ModelPerformanceView';
import {
  DataExplorerView,
  EarlyWarningsView,
  EmergencyResourcesView,
} from './views/PreparednessViews';
import { RainfallIntelligenceView } from './views/RainfallIntelligenceView';
import { ScenarioSimulatorView } from './views/ScenarioSimulatorView';

interface AnalyticsViewsProps {
  activeView: WorkspaceView;
  onReturnToOverview: () => void;
  locations: MonitoringLocation[];
  selectedLocationId: string;
  onSelectLocation: (id: string) => void;
  historicalEvents: HistoricalEvent[];
  activeEventId: string;
  onSelectHistoricalEvent: (ev: HistoricalEvent) => void;
  resources: ReservoirResource[];
  scenario: ScenarioParams;
  onChangeScenario: (next: ScenarioParams) => void;
  advisories: PublicAdvisory[];
  onToggleAcknowledge: (id: string) => void;
  onOpenAdvisoryModal: () => void;
  multiplier: number;
  timeStepIndex: number;
  contextMode: ForecastContextMode;
  historicalSource: HistoricalSourceMode;
  onNavigateToSimulator: () => void;
}

export const AnalyticsViews: React.FC<AnalyticsViewsProps> = ({
  activeView,
  onReturnToOverview,
  locations,
  selectedLocationId,
  onSelectLocation,
  historicalEvents,
  activeEventId,
  onSelectHistoricalEvent,
  resources,
  scenario,
  onChangeScenario,
  advisories,
  onToggleAcknowledge,
  onOpenAdvisoryModal,
  multiplier,
  timeStepIndex,
  contextMode,
  historicalSource,
  onNavigateToSimulator,
}) => {
  if (activeView === 'overview' || activeView === 'explore-map') return null;

  return (
    <div className="flex-1 overflow-y-auto px-8 py-6">
      {activeView === 'rainfall-intelligence' && (
        <RainfallIntelligenceView
          locations={locations}
          selectedLocationId={selectedLocationId}
          onSelectLocation={onSelectLocation}
          onFocusMap={onReturnToOverview}
          contextMode={contextMode}
          historicalSource={historicalSource}
          multiplier={multiplier}
          timeStepIndex={timeStepIndex}
          soilOverride={scenario.soilSaturationOverride}
        />
      )}

      {activeView === 'model-performance' && <ModelPerformanceView />}

      {activeView === 'historical-analytics' && (
        <HistoricalAnalyticsView
          locations={locations}
          historicalEvents={historicalEvents}
          activeEventId={activeEventId}
          onSelectHistoricalEvent={onSelectHistoricalEvent}
          onReturnToOverview={onReturnToOverview}
        />
      )}

      {activeView === 'flood-susceptibility' && (
        <FloodSusceptibilityView
          locations={locations}
          contextMode={contextMode}
          historicalSource={historicalSource}
          timeStepIndex={timeStepIndex}
          multiplier={multiplier}
          onOpenSimulator={() => {
            onChangeScenario({ ...scenario });
            onNavigateToSimulator();
          }}
        />
      )}

      {activeView === 'scenario-simulator' && (
        <ScenarioSimulatorView
          locations={locations}
          scenario={scenario}
          onChangeScenario={onChangeScenario}
          timeStepIndex={timeStepIndex}
          onReturnToOverview={onReturnToOverview}
        />
      )}

      {activeView === 'early-warnings' && (
        <EarlyWarningsView
          advisories={advisories}
          onToggleAcknowledge={onToggleAcknowledge}
          onOpenAdvisoryModal={onOpenAdvisoryModal}
        />
      )}

      {activeView === 'emergency-resources' && (
        <EmergencyResourcesView fallbackResources={resources} />
      )}

      {activeView === 'data-explorer' && <DataExplorerView locations={locations} />}
    </div>
  );
};
