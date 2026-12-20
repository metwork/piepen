import {parentPort,workerData} from 'node:worker_threads'
import {trainClassifier} from './classifier.mjs'

parentPort.postMessage(trainClassifier(workerData))
