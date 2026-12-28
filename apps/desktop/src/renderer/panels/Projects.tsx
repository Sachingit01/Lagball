import type { Environment, Project } from "@pulse/contracts";
import { type FormEvent, useState } from "react";
import { call } from "../api.ts";
import { useStore } from "../store.ts";
import { Empty, ErrorText, Field, Panel } from "../ui.tsx";

function useSubmit() {
  const [error, setError] = useState("");
  return {
    error,
    async run(action: () => Promise<unknown>) {
      try {
        setError("");
        await action();
        return true;
      } catch (cause) {
        setError((cause as Error).message);
        return false;
      }
    },
  };
}

function ProjectForm({ project, onDone }: { project: Project | null; onDone: () => void }) {
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const { error, run } = useSubmit();
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const fields = { name, description };
      const saved = project
        ? await call("projects.update", { id: project.id, ...fields })
        : await call("projects.create", fields);
      await useStore.getState().loadProjects();
      await useStore.getState().selectProject(saved.id);
      onDone();
    });
  };
  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-3 px-4 py-3">
      <Field label="Project name">
        <input required value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Description">
        <input value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <button type="submit" className="primary">
        {project ? "Save project" : "Create project"}
      </button>
      {project && (
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </form>
  );
}

function EnvironmentForm({
  projectId,
  environment,
  onDone,
}: {
  projectId: string;
  environment: Environment | null;
  onDone: () => void;
}) {
  const [name, setName] = useState(environment?.name ?? "");
  const [baseUrl, setBaseUrl] = useState(environment?.baseUrl ?? "");
  const { error, run } = useSubmit();
  const save = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      if (environment) await call("environments.update", { id: environment.id, name, baseUrl });
      else await call("environments.create", { projectId, name, baseUrl });
      await useStore.getState().selectProject(projectId);
      setName("");
      setBaseUrl("");
      onDone();
    });
  };
  return (
    <form onSubmit={save} className="flex flex-wrap items-end gap-3 px-4 py-3">
      <Field label="Environment name">
        <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="local" />
      </Field>
      <Field label="Base URL (only sites you are authorized to test)">
        <input
          required
          type="url"
          size={36}
          value={baseUrl}
          onChange={(e) => setBaseUrl(e.target.value)}
          placeholder="http://localhost:3000"
        />
      </Field>
      <button type="submit">{environment ? "Save environment" : "Add environment"}</button>
      {environment && (
        <button type="button" onClick={onDone}>
          Cancel
        </button>
      )}
      {error && <ErrorText>{error}</ErrorText>}
    </form>
  );
}

export function Projects() {
  const { projects, environments, projectId, selectProject, report } = useStore();
  const [editing, setEditing] = useState<Project | null>(null);
  const [editingEnv, setEditingEnv] = useState<Environment | null>(null);
  // The forms stay out of the way once there is something to look at.
  const [adding, setAdding] = useState<"project" | "environment" | null>(null);

  async function remove(kind: "project" | "environment", id: string, name: string) {
    const warning =
      kind === "project"
        ? "Its environments, sessions, recordings and saved logins are deleted."
        : "Sessions recorded against it are kept.";
    if (!window.confirm(`Delete ${kind} "${name}"? ${warning} This cannot be undone.`)) return;
    try {
      await call(kind === "project" ? "projects.delete" : "environments.delete", { id });
      await useStore.getState().loadProjects();
    } catch (error) {
      report(error);
    }
  }

  return (
    <Panel
      title="Projects"
      actions={
        projects.length > 0 && (
          <button type="button" aria-expanded={adding === "project"} onClick={() => setAdding("project")}>
            New project
          </button>
        )
      }
    >
      {(editing || adding === "project" || projects.length === 0) && (
        <ProjectForm
          key={editing?.id ?? "new"}
          project={editing}
          onDone={() => {
            setEditing(null);
            setAdding(null);
          }}
        />
      )}
      {projects.length === 0 ? (
        <Empty>Create a project, then add the URL you want to measure as an environment.</Empty>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Project</th>
              <th>Description</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((project) => (
              <tr key={project.id}>
                <td>
                  <button
                    type="button"
                    aria-pressed={project.id === projectId}
                    onClick={() => void selectProject(project.id)}
                  >
                    {project.name}
                  </button>
                </td>
                <td>{project.description}</td>
                <td className="flex gap-2">
                  <button type="button" onClick={() => setEditing(project)} aria-label={`Edit project ${project.name}`}>
                    Edit
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() => void remove("project", project.id, project.name)}
                    aria-label={`Delete project ${project.name}`}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {projectId && (
        <>
          <div className="flex items-center gap-3 px-4 pt-6 pb-1">
            <h3 className="m-0 text-[13px] font-semibold">Environments</h3>
            {environments.length > 0 && (
              <button type="button" onClick={() => setAdding("environment")}>
                New environment
              </button>
            )}
          </div>
          {(editingEnv || adding === "environment" || environments.length === 0) && (
            <EnvironmentForm
              key={editingEnv?.id ?? `new-${projectId}`}
              projectId={projectId}
              environment={editingEnv}
              onDone={() => {
                setEditingEnv(null);
                setAdding(null);
              }}
            />
          )}
          {environments.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Base URL</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {environments.map((env) => (
                  <tr key={env.id}>
                    <td>{env.name}</td>
                    <td className="mono">{env.baseUrl}</td>
                    <td className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingEnv(env)}
                        aria-label={`Edit environment ${env.name}`}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="danger"
                        onClick={() => void remove("environment", env.id, env.name)}
                        aria-label={`Delete environment ${env.name}`}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </Panel>
  );
}
