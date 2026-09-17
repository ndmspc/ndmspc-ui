import type {
    FormProperties,
    LoadFormsResponse,
    QuestionnaireSchema,
} from "@/app_old/types/forms";
import { wsFetch } from "@/app_old/api/wsRequest";

interface QuestionnaireSubmissionResponse {
  result?: string;
  error?: string;
}

interface QuestionnairesApiResponse {
    result?: string;
    error?: string;
    forms?: QuestionnaireSchema[];
}

export async function postQuestionnaireResponse(apiUrl: string, answers: FormProperties): Promise<QuestionnaireSubmissionResponse | null> {
    const payload = {
        form: answers,
        fieldOrder: buildFormFieldOrder(answers),
    };

    const response = await wsFetch(apiUrl, "form", {
        method: "POST",
        headers: {
        "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
    });

    const result: QuestionnaireSubmissionResponse | null =
        await response.json().catch(() => null);

    if (!response.ok) {
        throw new Error(
        result?.error || `Failed to submit questionnaire: ${response.status}`
        );
    }

    if (result?.result === "failure") {
        throw new Error(result.error || "Questionnaire submission failed");
    }

    return result;
}

export async function fetchQuestionnaires( apiUrl: string, location: string ): Promise<LoadFormsResponse> {
    let response: Awaited<ReturnType<typeof wsFetch<QuestionnairesApiResponse>>>;

    try {
        const params = new URLSearchParams({ location });

        response = await wsFetch(
            apiUrl,
            `questionnaires?${params.toString()}`
        );

    } catch {
        throw new Error("Connection failed.");
    }

    if (response.status === 404) {
        throw new Error("No questionnaires found.");
    }

    if (!response.ok) {
        throw new Error("Failed to load questionnaires.");
    }

    const data: QuestionnairesApiResponse = await response
        .json()
        .catch(() => {
            throw new Error("Invalid server response.");
        });

    if (data.result === "failure") {
        throw new Error(data.error || "Failed to load questionnaires.");
    }

    return { forms: data.forms || [] } satisfies LoadFormsResponse;
}


//  *** private methods for api functions ***

function buildFormFieldOrder(value: any, prefix = ""): string[] {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        return prefix ? [prefix] : [];
    }

    return Object.keys(value).flatMap((key) => {
        const fieldName = prefix ? `${prefix}_${key}` : key;
        const fieldValue = value[key];

        if (fieldValue && typeof fieldValue === "object" && !Array.isArray(fieldValue)) {
        return buildFormFieldOrder(fieldValue, fieldName);
        }

        return [fieldName];
    });
}
