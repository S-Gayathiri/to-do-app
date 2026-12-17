async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export async function fetchAllTasks() {
  const data = await requestJson('/api/tasks');
  return data.tasks || [];
}

export async function createTaskRecord(task) {
  return requestJson('/api/tasks', {
    method: 'POST',
    body: JSON.stringify({ task })
  });
}

export async function updateTaskRecord(task) {
  return requestJson('/api/tasks', {
    method: 'PUT',
    body: JSON.stringify({ task })
  });
}

export async function carryForwardTaskRecords(taskIds, targetDate) {
  return requestJson('/api/tasks', {
    method: 'PUT',
    body: JSON.stringify({ action: 'carry_forward', taskIds, targetDate })
  });
}

export async function deleteTaskRecord(taskId) {
  return requestJson('/api/delete-task', {
    method: 'POST',
    body: JSON.stringify({ taskId })
  });
}
