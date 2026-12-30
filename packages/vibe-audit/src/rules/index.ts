/**
 * BUILTIN_RULES - the rule registry. Security rules first, then quality.
 *
 * Order matters for output stability; the runner sorts findings by severity.
 */

import type { Rule } from "../types";

import { hardcodedCredentialsRule } from "./hardcoded-credentials";
import { clientExposedSecretRule, envFileExposedRule } from "./secret-boundaries";
import { supabaseRlsRule, firebaseOpenRulesRule } from "./database-access";
import { missingAuthRule, unverifiedWebhookRule } from "./server-endpoints";
import { sqlInjectionRule, untrustedInputSinkRule, unsafeHtmlOrEvalRule } from "./injection";
import { commandInjectionRule } from "./command-injection";
import { insecureConfigRule } from "./insecure-config";
import { aiEndpointAbuseRule, llmOutputSinkRule } from "./ai-app";
import { agentConfigRiskRule, credentialHarvestingRule, supplyChainRiskRule } from "./untrusted-automation";
import { predictableRandomnessRule } from "./predictable-randomness";
import { regexRedosRiskRule } from "./regex-redos-risk";
import { testTheaterRule } from "./test-theater";
import { typeSafetyBypassesRule } from "./type-safety-bypasses";
import { stubMarkersRule } from "./stub-markers";
import { commentDensityRule } from "./comment-density";

export const BUILTIN_RULES: readonly Rule[] = [
  credentialHarvestingRule,
  hardcodedCredentialsRule,
  clientExposedSecretRule,
  envFileExposedRule,
  supabaseRlsRule,
  firebaseOpenRulesRule,
  missingAuthRule,
  unverifiedWebhookRule,
  aiEndpointAbuseRule,
  llmOutputSinkRule,
  sqlInjectionRule,
  untrustedInputSinkRule,
  unsafeHtmlOrEvalRule,
  commandInjectionRule,
  insecureConfigRule,
  agentConfigRiskRule,
  supplyChainRiskRule,
  predictableRandomnessRule,
  regexRedosRiskRule,
  testTheaterRule,
  typeSafetyBypassesRule,
  stubMarkersRule,
  commentDensityRule,
];

export {
  aiEndpointAbuseRule,
  llmOutputSinkRule,
  credentialHarvestingRule,
  hardcodedCredentialsRule,
  clientExposedSecretRule,
  envFileExposedRule,
  supabaseRlsRule,
  firebaseOpenRulesRule,
  missingAuthRule,
  unverifiedWebhookRule,
  sqlInjectionRule,
  untrustedInputSinkRule,
  unsafeHtmlOrEvalRule,
  commandInjectionRule,
  insecureConfigRule,
  agentConfigRiskRule,
  supplyChainRiskRule,
  predictableRandomnessRule,
  regexRedosRiskRule,
  testTheaterRule,
  typeSafetyBypassesRule,
  stubMarkersRule,
  commentDensityRule,
};
