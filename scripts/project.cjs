// Explicit targets keep Firebase Admin and REST tools independent of CLI/ADC defaults.
const projectId = "pigandpingolf";

function requireProject(actual) {
  if (actual !== projectId) {
    throw new Error(`Expected Firebase project ${projectId}, received ${actual || "(unset)"}.`);
  }
}

module.exports = { projectId, requireProject };
