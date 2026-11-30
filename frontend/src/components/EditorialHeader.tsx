import React from 'react';
import { BellPlus, RefreshCw } from 'lucide-react';
import { ForecastContextMode } from '../types/hydromet';

interface EditorialHeaderProps {
  title: string;
  contextMode: ForecastContextMode;
  onChangeContextMode: (mode: ForecastContextMode) => void;
  contextSubtitle: string;
  onOpenAdvisoryModal: () => void;
  onRefresh: () => void;
  refreshing?: boolean;
}

export const EditorialHeader: React.FC<EditorialHeaderProps> = ({
  title,
  contextMode,
  onChangeContextMode,
  contextSubtitle,
  onOpenAdvisoryModal,
  onRefresh,
  refreshing = false,
}) => {
  const modeMeta: Record<ForecastContextMode, { label: string; dotColor: string }> = {
    live: { label: 'Live NWP Forecast', dotColor: 'bg-[#819A73]' },
    historical: { label: 'Historical Record & ML Replay', dotColor: 'bg-[#C7B795]' },
    scenario: { label: 'Hypothetical Scenario', dotColor: 'bg-[#C88D55]' },
  };

  return (
    <header className="px-6 py-4 border-b border-[#A0AA9C]/12 bg-[#101310] flex items-center justify-between gap-6 shrink-0">
      <div className="min-w-0">
        <div className="flex items-baseline gap-3">
          <h1 className="font-editorial text-[28px] leading-none text-[#EDECE3] tracking-tight truncate">
            {title}
          </h1>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-[#A0AA9C] whitespace-nowrap">
            <span className={`w-1.5 h-1.5 rounded-full ${modeMeta[contextMode].dotColor}`} />
            <span>{modeMeta[contextMode].label}</span>
          </span>
        </div>
        <p className="text-xs text-[#A0AA9C] mt-1.5 truncate">{contextSubtitle}</p>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        {/* Clean Context Switcher */}
        <div
          role="group"
          aria-label="Data context mode"
          className="p-1 rounded-lg bg-[#141A14] border border-[#A0AA9C]/14 flex items-center gap-0.5"
        >
          <button
            type="button"
            onClick={() => onChangeContextMode('live')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              contextMode === 'live'
                ? 'bg-[#29382B] text-[#EDECE3]'
                : 'text-[#A0AA9C] hover:text-[#EDECE3]'
            }`}
          >
            Live Forecast
          </button>
          <button
            type="button"
            onClick={() => onChangeContextMode('historical')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              contextMode === 'historical'
                ? 'bg-[#29382B] text-[#C7B795]'
                : 'text-[#A0AA9C] hover:text-[#EDECE3]'
            }`}
          >
            Historical
          </button>
          <button
            type="button"
            onClick={() => onChangeContextMode('scenario')}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              contextMode === 'scenario'
                ? 'bg-[#29382B] text-[#C88D55]'
                : 'text-[#A0AA9C] hover:text-[#EDECE3]'
            }`}
          >
            Scenario
          </button>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh feed"
          className="p-2 rounded-lg bg-[#141A14] border border-[#A0AA9C]/14 text-[#A0AA9C] hover:text-[#EDECE3] hover:bg-[#19221A] transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin text-[#BBD0A8]' : ''}`} />
        </button>

        {/* Single Refined Primary Action */}
        <button
          type="button"
          onClick={onOpenAdvisoryModal}
          className="px-4 py-2 rounded-lg bg-[#BBD0A8] hover:bg-[#cbe0b9] text-[#101310] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <BellPlus className="w-3.5 h-3.5" />
          <span>Issue Advisory</span>
        </button>
      </div>
    </header>
  );
};
