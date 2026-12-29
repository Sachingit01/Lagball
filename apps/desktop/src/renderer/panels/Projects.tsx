import type { Environment, Project } from "@lagball/contracts";
import { type FormEvent, useState } from "react";
import { call } from "../api.ts";
import { Icon } from "../icons.tsx";
import { useStore } from "../store.ts";
import { DataTable, Empty, ErrorText, Field, Panel } from "../ui.tsx";
import { Badge, Card } from "../viz.tsx";
import { openPanel } from "../workspace.tsx";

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
  const { projects, environments, projectId, environmentId, selectProject, report } = useStore();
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
      view="projects"
      actions={
        projects.length > 0 && (
          <button type="button" aria-expanded={adding === "project"} onClick={() => setAdding("project")}>
            <Icon name="plus" />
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
        <Empty
          icon="projects"
          title="No project yet"
          action={{ label: "Start with an address instead", run: () => openPanel("overview") }}
        >
          Create a project, then add the URL you want to measure as an environment.
        </Empty>
      ) : (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-2.5 p-4">
          {projects.map((project) => (
            <li
              key={project.id}
              className={`card flex flex-col gap-2 p-3.5 ${project.id === projectId ? "border-(--accent)!" : ""}`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  className="link title min-w-0 justify-start! text-[15px]"
                  aria-pressed={project.id === projectId}
                  onClick={() => void selectProject(project.id)}
                >
                  <span className="truncate">{project.name}</span>
                </button>
                {project.id === projectId && <Badge tone="accent">Open</Badge>}
              </div>
              <p className="m-0 flex-1 break-words text-(--muted)">{project.description || "No description"}</p>
              <div className="flex gap-2">
                <button type="button" onClick={() => setEditing(project)} aria-label={`Edit project ${project.name}`}>
                  <Icon name="edit" size={14} />
                  Edit
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => void remove("project", project.id, project.name)}
                  aria-label={`Delete project ${project.name}`}
                >
                  <Icon name="trash" size={14} />
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {projectId && (
        <div className="px-4 pb-4">
          <Card
            title="Environments"
            hint="The addresses of this project, such as local, staging and live. Recordings open the one in use."
            actions={
              environments.length > 0 && (
                <button type="button" onClick={() => setAdding("environment")}>
                  <Icon name="plus" />
                  New environment
                </button>
              )
            }
          >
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
              <DataTable
                label="Environments"
                heads={["Name", "Base URL", "In use", "Actions"]}
                rows={environments.map((env) => ({
                  key: env.id,
                  selected: env.id === environmentId,
                  cells: [
                    env.name,
                    <span key="url" className="mono break-all">
                      {env.baseUrl}
                    </span>,
                    <button
                      key="use"
                      type="button"
                      aria-pressed={env.id === environmentId}
                      aria-label={`Use environment ${env.name}`}
                      onClick={() => useStore.setState({ environmentId: env.id })}
                    >
                      {env.id === environmentId ? "In use" : "Use"}
                    </button>,
                    <span key="actions" className="flex gap-2">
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
                    </span>,
                  ],
                }))}
              />
            )}
          </Card>
        </div>
      )}
    </Panel>
  );
}
