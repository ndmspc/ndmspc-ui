export interface WorkspaceFormConfig {
  location?: string;
  selectedFormId?: string;
  availableForms: QuestionnaireSchema[];
}

export interface LoadFormsResponse {
  forms: QuestionnaireSchema[];
}

export interface QuestionnaireSchema {
  type: "object";
  title: string;
  q_type: string;
  description?: string;
  properties: FormProperties;
}

export type FormProperties = Record<string, any>;
