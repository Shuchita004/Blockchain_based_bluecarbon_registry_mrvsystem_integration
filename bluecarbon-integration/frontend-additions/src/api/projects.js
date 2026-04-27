// src/api/projects.js  ← REPLACE YOUR EXISTING FILE

import API from "./axios";

export const getProjects         = ()       => API.get("/projects");
export const getApprovedProjects = ()       => API.get("/projects/approved");
export const getMyProjects       = ()       => API.get("/projects/my");
export const createProject       = (data)   => API.post("/projects", data);
