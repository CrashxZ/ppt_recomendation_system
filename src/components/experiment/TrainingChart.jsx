import { useEffect, useRef } from "react";
import { mountTrainingChart } from "../../../playground/trainingChart";
import { useExperiment } from "./ExperimentContext";

export default function TrainingChart() {
  const { data } = useExperiment();
  const chart = useRef(null);
  useEffect(() => mountTrainingChart(chart.current, data.train_clients.runs), [data]);

  return <details className="experiment-training-details">
    <summary>Training history <span>Standard FL → TAPPFL</span></summary>
    <div ref={chart} className="experiment-training" />
  </details>;
}
