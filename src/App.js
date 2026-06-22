import { useState } from "react";
import UserDashboard from "./components/UserDashboard";
import SleepReport from "./SleepReport";

function App() {
  const [selectedUid, setSelectedUid] = useState(null);

  if (selectedUid) {
    return (
      <SleepReport
        uid={selectedUid}
        onBack={() => setSelectedUid(null)}
      />
    );
  }

  return <UserDashboard onSelectUser={setSelectedUid} />;
}

export default App;
