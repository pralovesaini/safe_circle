import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LocalHinglishNlpProvider } from '../providers/localHinglishNlpProvider.js';
import { ALL_AI_CATEGORIES } from '../constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export class ModelEvaluator {
  constructor(provider = null) {
    this.provider = provider || new LocalHinglishNlpProvider();
  }

  /**
   * Run full evaluation on synthetic dataset
   * @param {string} datasetPath - Optional path to dataset JSON
   */
  async evaluate(customDatasetPath = null) {
    const datasetFilePath = customDatasetPath || path.resolve(__dirname, '../datasets/syntheticHinglishDataset.json');
    const rawData = fs.readFileSync(datasetFilePath, 'utf8');
    const dataset = JSON.parse(rawData);

    const examples = dataset.examples || [];
    const total = examples.length;

    if (total === 0) {
      throw new Error('Dataset is empty');
    }

    // Initialize confusion matrix
    // Matrix[actual][predicted]
    const matrix = {};
    for (const actual of ALL_AI_CATEGORIES) {
      matrix[actual] = {};
      for (const pred of ALL_AI_CATEGORIES) {
        matrix[actual][pred] = 0;
      }
    }

    let correctCount = 0;
    let totalLatencyMs = 0;

    // Run inference on all held-out test samples
    for (const ex of examples) {
      const start = Date.now();
      const pred = await this.provider.classifyReport(ex.text);
      const latency = Date.now() - start;
      totalLatencyMs += latency;

      const actualCat = ex.category;
      const predCat = pred.category;

      if (matrix[actualCat] && matrix[actualCat][predCat] !== undefined) {
        matrix[actualCat][predCat] += 1;
      }

      if (actualCat === predCat) {
        correctCount += 1;
      }
    }

    // Compute Metrics
    const accuracy = correctCount / total;
    const perClassMetrics = {};
    let sumPrecision = 0;
    let sumRecall = 0;
    let sumF1 = 0;

    for (const cat of ALL_AI_CATEGORIES) {
      const tp = matrix[cat][cat] || 0;
      let fp = 0;
      let fn = 0;

      for (const otherCat of ALL_AI_CATEGORIES) {
        if (otherCat !== cat) {
          fp += matrix[otherCat][cat] || 0;
          fn += matrix[cat][otherCat] || 0;
        }
      }

      const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
      const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
      const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

      perClassMetrics[cat] = {
        precision: Math.round(precision * 1000) / 1000,
        recall: Math.round(recall * 1000) / 1000,
        f1Score: Math.round(f1 * 1000) / 1000,
        support: examples.filter((e) => e.category === cat).length
      };

      sumPrecision += precision;
      sumRecall += recall;
      sumF1 += f1;
    }

    const numClasses = ALL_AI_CATEGORIES.length;
    const macroPrecision = Math.round((sumPrecision / numClasses) * 1000) / 1000;
    const macroRecall = Math.round((sumRecall / numClasses) * 1000) / 1000;
    const macroF1 = Math.round((sumF1 / numClasses) * 1000) / 1000;
    const avgLatencyMs = Math.round((totalLatencyMs / total) * 100) / 100;

    return {
      metadata: {
        provider: this.provider.getName(),
        totalSamples: total,
        disclaimer: dataset.metadata?.disclaimer
      },
      summary: {
        accuracy: Math.round(accuracy * 1000) / 1000,
        macroPrecision,
        macroRecall,
        macroF1,
        avgLatencyMs
      },
      perClassMetrics,
      confusionMatrix: matrix
    };
  }
}

export default ModelEvaluator;

