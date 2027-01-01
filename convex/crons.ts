import { cronJobs } from 'convex/server';
import { internal } from './_generated/api.js';

const crons = cronJobs();
crons.daily('clear unused uploads', { hourUTC: 8, minuteUTC: 0 }, internal.profile.sweep, {});
export default crons;
