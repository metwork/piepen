import { parentPort, workerData } from 'node:worker_threads'
import { trainClassifier } from './classifier.mjs'

Object.setPrototypeOf(workerData.tags, null)
parentPort.postMessage(trainClassifier(workerData))
