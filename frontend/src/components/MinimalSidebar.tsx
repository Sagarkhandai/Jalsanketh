import React from 'react';
import {
  Activity,
  Bell,
  CloudRain,
  Compass,
  Database,
  History,
  LayoutGrid,
  LifeBuoy,
  SlidersHorizontal,
  Waves,
} from 'lucide-react';
import { WorkspaceView } from '../types/hydromet';

interface MinimalSidebarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  unacknowledgedCount: number;
}

export const MinimalSidebar: React.FC<MinimalSidebarProps> = ({
  activeView,
  onSelectView,
  unacknowledgedCount,
}) => {
  const navGroups: Array<{
    heading: string;
    items: Array<{
      id: WorkspaceView;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      count?: number;
    }>;
  }> = [
    {
      heading: 'Observatory',
      items: [
        { id: 'overview', label: 'Overview', icon: LayoutGrid },
        { id: 'rainfall-intelligence', label: 'Rainfall Intelligence', icon: CloudRain },
        { id: 'explore-map', label: 'Explore Map', icon: Compass },
      ],
    },
    {
      heading: 'Analysis & Models',
      items: [
        { id: 'historical-analytics', label: 'Historical Analytics', icon: History },
        { id: 'model-performance', label: 'Model Performance', icon: Activity },
        { id: 'flood-susceptibility', label: 'Flood Susceptibility', icon: Waves },
      ],
    },
    {
      heading: 'Preparedness',
      items: [
        {
          id: 'early-warnings',
          label: 'Early Warnings',
          icon: Bell,
          count: unacknowledgedCount > 0 ? unacknowledgedCount : undefined,
        },
        { id: 'scenario-simulator', label: 'Scenario Simulator', icon: SlidersHorizontal },
        { id: 'emergency-resources', label: 'Emergency Resources', icon: LifeBuoy },
        { id: 'data-explorer', label: 'Data Explorer', icon: Database },
      ],
    },
  ];

  return (
    <aside className="w-[232px] shrink-0 h-full bg-[#141A14] border-r border-[#A0AA9C]/12 flex flex-col justify-between select-none z-30">
      <div className="flex flex-col h-full min-h-0">
        {/* Editorial Brand Mark */}
        <button
          type="button"
          onClick={() => onSelectView('overview')}
          className="px-5 pt-5 pb-3.5 text-left cursor-pointer group shrink-0"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#819A73] shrink-0" />
            <span className="font-editorial text-[24px] leading-none tracking-tight text-[#EDECE3] group-hover:text-[#BBD0A8] transition-colors">
              Jal-Sanketh
            </span>
          </div>
          <p className="text-[11px] text-[#A0AA9C] mt-1 pl-5">
            Odisha Environmental Atlas
          </p>
        </button>

        {/* Clean Unclipped Navigation */}
        <nav
          aria-label="Primary navigation"
          className="flex-1 overflow-y-auto px-3 py-1.5 space-y-4 min-h-0"
        >
          {navGroups.map((group) => (
            <div key={group.heading}>
              <div className="px-2.5 pb-1.5 text-[10.5px] font-medium text-[#A0AA9C]/70 tracking-wide">
                {group.heading}
              </div>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => onSelectView(item.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
                          isActive
                            ? 'bg-[#29382B] text-[#EDECE3] font-medium'
                            : 'text-[#A0AA9C] hover:text-[#EDECE3] hover:bg-[#19221A]'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive ? 'text-[#BBD0A8]' : 'text-[#A0AA9C]'
                            }`}
                          />
                          <span>{item.label}</span>
                        </span>
                        {item.count !== undefined && (
                          <span className="tech-num text-[11px] text-[#C7B795] font-medium pl-2">
                            {item.count}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* Quiet Observational Provenance Footer */}
        <div className="px-5 py-3.5 border-t border-[#A0AA9C]/10 text-[11px] text-[#A0AA9C]/80 leading-snug shrink-0">
          <p className="text-[#EDECE3]/85 font-medium">IMD &amp; NWDP Network</p>
          <p className="mt-0.5">24 stations · 4,759 labeled rows</p>
        </div>
      </div>
    </aside>
  );
};
