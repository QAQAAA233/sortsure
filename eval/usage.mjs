import { createRest } from './cf_rest.mjs';
const rest = await createRest();
const u = await rest.usageToday();
console.log(`Workers AI today (UTC day): ${Math.round(u.neurons)} of 10000 neurons, ${u.calls} calls`);
