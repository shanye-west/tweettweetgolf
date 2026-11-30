// The CLI supplies the resolved --project (including aliases) to each predeploy hook.
const { requireProject } = require("./project.cjs");
requireProject(process.env.GCLOUD_PROJECT);
