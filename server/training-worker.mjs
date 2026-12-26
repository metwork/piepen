// The thread that training.mjs starts.
import { parentPort, workerData } from 'node:worker_threads'
import { trainClassifier } from '../shared/classifier.mjs'

Object.setPrototypeOf(workerData.tags, null)
parentPort.postMessage(trainClassifier(workerData))
