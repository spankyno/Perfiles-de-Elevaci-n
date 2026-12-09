/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { MapView } from './components/MapView';
import { ElevationChart } from './components/ElevationChart';
import { StatsPanel } from './components/StatsPanel';
import { ToolsModal } from './components/ToolsModal';
import { DemComparisonModal } from './components/DemComparisonModal';
import { AboutModal } from './components/AboutModal';
import { SettingsModal } from './components/SettingsModal';
import { ElevationProfile, AnalysisQualityConfig, LatLng, UnitSystem } from './types';
import { generateMockProfile, PRESET_ROUTES } from './services/elevationService';

export default function App() {
  const [unitSystem, setUnitSystem] = useState<UnitSystem>('metric');
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);
  
  // Multiple waypoints supporting road tracks / multi-point routing
  const [waypoints, setWaypoints] = useState<LatLng[]>([
    PRESET_ROUTES[0].origin,
    { lat: 40.7878, lng: -3.9950 },
    PRESET_ROUTES[0].destination
  ]);

  const [selectedProviderId, setSelectedProviderId] = useState<string>('auto');
  
  const [qualityConfig, setQualityConfig] = useState<AnalysisQualityConfig>({
    mode: 'balanced',
    sampleSeparation: 30,
    modelResolution: '30m',
    interpolation: 'bilinear',
    smoothing: true,
    showSlopes: true,
    showSamples: false,
    showAdvancedStats: true,
  });

  const [activeProfile, setActiveProfile] = useState<ElevationProfile | null>(null);
  const [isCalculating, setIsCalculating] = useState<boolean>(false);
  const [pickingMode, setPickingMode] = useState<'origin' | 'destination' | 'waypoint' | null>(null);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [isChartExpanded, setIsChartExpanded] = useState<boolean>(false);

  // Modals state
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isDemComparisonOpen, setIsDemComparisonOpen] = useState(false);
  const [isAboutOpen, setIsAboutOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Sync dark class with document.documentElement
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Generate initial profile on mount
  useEffect(() => {
    handleGenerateProfile(PRESET_ROUTES[0].name);
  }, []);

  const handleGenerateProfile = (routeName?: string) => {
    setIsCalculating(true);
    setTimeout(() => {
      const name = routeName || 'Estudio Topográfico de Carretera / Track';
      const profile = generateMockProfile(name, waypoints, selectedProviderId, qualityConfig);
      setActiveProfile(profile);
      setIsCalculating(false);
    }, 450);
  };

  const handlePickCoordinate = (latLng: LatLng) => {
    if (pickingMode === 'waypoint') {
      if (waypoints.length <= 1) {
        setWaypoints([...waypoints, latLng]);
      } else {
        const updated = [...waypoints];
        updated.splice(updated.length - 1, 0, latLng);
        setWaypoints(updated);
      }
      setPickingMode(null);
    }
  };

  const handleToggleUnits = () => {
    setUnitSystem(prev => (prev === 'metric' ? 'imperial' : 'metric'));
  };

  return (
    <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-100 dark:bg-slate-950 font-sans antialiased text-slate-900 dark:text-slate-100 transition-colors">
      {/* Top Navbar */}
      <Navbar
        unitSystem={unitSystem}
        onToggleUnits={handleToggleUnits}
        onOpenTools={() => setIsToolsOpen(true)}
        onOpenDemComparison={() => setIsDemComparisonOpen(true)}
        onOpenAbout={() => setIsAboutOpen(true)}
        onOpenSettings={() => setIsSettingsOpen(true)}
        isDarkMode={isDarkMode}
        onToggleTheme={() => setIsDarkMode(!isDarkMode)}
      />

      {/* Main Studio Workspace */}
      <div className="flex flex-col lg:flex-row flex-1 overflow-hidden relative">
        {/* Left Configuration Sidebar */}
        <Sidebar
          waypoints={waypoints}
          setWaypoints={setWaypoints}
          selectedProviderId={selectedProviderId}
          setSelectedProviderId={setSelectedProviderId}
          qualityConfig={qualityConfig}
          setQualityConfig={setQualityConfig}
          onGenerateProfile={handleGenerateProfile}
          isCalculating={isCalculating}
          unitSystem={unitSystem}
          activeProfile={activeProfile}
          pickingMode={pickingMode}
          setPickingMode={setPickingMode}
        />

        {/* Central Work Area (Map + Elevation Chart + Stats) */}
        <div className="flex-1 flex flex-col h-full overflow-hidden relative">
          {/* Interactive GIS Map with (+) crosshair cursor */}
          <MapView
            waypoints={waypoints}
            activeProfile={activeProfile}
            pickingMode={pickingMode}
            onPickCoordinate={handlePickCoordinate}
            hoveredIndex={hoveredIndex}
          />

          {/* Elevation Profile Chart */}
          <ElevationChart
            activeProfile={activeProfile}
            unitSystem={unitSystem}
            onHoverPoint={setHoveredIndex}
            isExpanded={isChartExpanded}
            onToggleExpand={() => setIsChartExpanded(!isChartExpanded)}
          />

          {/* Statistics Panel */}
          <StatsPanel activeProfile={activeProfile} unitSystem={unitSystem} />
        </div>
      </div>

      {/* Modals */}
      <ToolsModal
        isOpen={isToolsOpen}
        onClose={() => setIsToolsOpen(false)}
        activeProfile={activeProfile}
      />

      <DemComparisonModal
        isOpen={isDemComparisonOpen}
        onClose={() => setIsDemComparisonOpen(false)}
      />

      <AboutModal
        isOpen={isAboutOpen}
        onClose={() => setIsAboutOpen(false)}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        unitSystem={unitSystem}
        onToggleUnits={handleToggleUnits}
      />
    </div>
  );
}
