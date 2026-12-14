import ModeCard from '../components/ModeCard.jsx';
import PowerCard from '../components/PowerCard.jsx';
import ClimateCard from '../components/ClimateCard.jsx';
import PlanTimeline from '../components/PlanTimeline.jsx';
import HouseMap from '../components/HouseMap.jsx';
import { QueuePanel, ActivityFeed } from '../components/Feeds.jsx';
import PowerHistory from '../components/PowerHistory.jsx';
import { UpcomingSchedules } from '../components/Schedules.jsx';

export default function Dashboard({ state, run, onSelect }) {
  return (
    <>
      {/* One status band: what mode the home is in, how much power is used, and the climate. */}
      <div className="status-band">
        <ModeCard state={state} run={run} />
        <PowerCard state={state} onSelect={onSelect} />
        <ClimateCard state={state} />
      </div>
      <PlanTimeline state={state} />
      <div className="split">
        <div className="stack-col">
          <HouseMap state={state} run={run} onSelect={onSelect} />
          <PowerHistory state={state} />
        </div>
        <aside className="side">
          <QueuePanel state={state} onSelect={onSelect} />
          <UpcomingSchedules state={state} onSelect={onSelect} />
          <ActivityFeed log={state.log} />
        </aside>
      </div>
    </>
  );
}
