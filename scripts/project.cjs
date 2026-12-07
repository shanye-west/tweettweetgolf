// Explicit targets keep Firebase Admin and REST tools independent of CLI/ADC defaults.
const projectId = "tweettweetgolfapp";

function requireProject(actual) {
  if (actual !== projectId) {
    throw new Error(`Expected Firebase project ${projectId}, received ${actual || "(unset)"}.`);
  }
}

module.exports = { projectId, requireProject };
