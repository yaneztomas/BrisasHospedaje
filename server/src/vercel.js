import express from 'express';
import { createApp } from './app.js';

const app = createApp();
app.locals.expressRuntime = typeof express === 'function';

export default app;
