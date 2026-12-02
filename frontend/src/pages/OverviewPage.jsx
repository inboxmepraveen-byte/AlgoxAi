import React from 'react';
import MetricCards from '../components/MetricCards';
import WatchlistTable from '../components/WatchlistTable';

export default function OverviewPage() {
  return (
    <div className="overview-page">
      {/* 4 Quantitative Metric Cards */}
      <MetricCards />

      {/* Active Market Watchlist & AI Setups */}
      <WatchlistTable />
    </div>
  );
}
