import json

# Use the shared LLM settings (LLM_PROVIDER, LLM_MODEL, OLLAMA_URL from .env or the environment)
from llm import ask_llm


def parse_skills(answer):
    """Read the skill list from the model's answer; return [] if it is not valid JSON."""
    start, end = answer.find("{"), answer.rfind("}")
    if start == -1 or end == -1:
        return []
    try:
        data = json.loads(answer[start:end + 1])
    except json.JSONDecodeError:
        return []
    # The model may name the key differently, so take the first value
    skills = data.get("skills") if "skills" in data else next(iter(data.values()), [])
    return [str(s) for s in skills] if isinstance(skills, list) else []


def guess_skills(title):
    """Ask the configured LLM to guess likely skills for a job title."""
    prompt = (f"List the 8 most likely technical skills for the job title '{title}'. "
              'Answer only with JSON like {"skills": ["Python", "SQL"]}.')
    return parse_skills(ask_llm(prompt))


if __name__ == "__main__":
    print(guess_skills("Software Engineer"))