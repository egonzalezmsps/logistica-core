import { appMentionCallback } from './app_mention.js';
import { reactionAddedCallback } from './reaction_added.js';

/**
 * @param {import("@slack/bolt").App} app
 */
export const register = (app) => {
  app.event('app_mention', appMentionCallback);
  app.event('reaction_added', reactionAddedCallback);
};
