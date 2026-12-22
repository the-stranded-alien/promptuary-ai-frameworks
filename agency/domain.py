"""The business itself. No framework is imported here, on purpose.

Every architecture in the course uses these same types and this same policy,
so the only thing that changes between chapters is who does the work around them.
"""

from enum import StrEnum

from pydantic import BaseModel, Field


class Applicant(BaseModel):
    """Someone who would like a dragon."""

    id: str
    name: str
    email: str
    pitch: str
    home: str
    fire_safety: int = Field(ge=0, le=10)
    experience: int = Field(ge=0, le=10)
    missing_dragons: int = Field(default=0, ge=0)
    home_is_unclear: bool = False


class Settings(BaseModel):
    """The switches on the demo panel: things that go wrong, and design choices."""

    bad_form: bool = False
    runaway: bool = False
    flaky_registry: bool = False
    crash_after_shipping: bool = False
    idempotent_shipping: bool = True
    phone_in_same_node: bool = False
    fine_grained: bool = False
    middleware: list[str] = Field(default_factory=list)


class Case(BaseModel):
    """One adoption application, and everything needed to work on it."""

    id: str
    applicant: Applicant
    settings: Settings = Field(default_factory=Settings)


class Assessment(BaseModel):
    """The form an agent must fill in after investigating."""

    fire_safety: int = Field(ge=0, le=10, description="0 is a haystack, 10 is a volcano lair")
    experience: int = Field(ge=0, le=10, description="How well they can handle a dragon")
    missing_dragons: int = Field(ge=0, description="Dragons they have lost before")
    confidence: float = Field(ge=0, le=1, description="How sure the agent is")
    summary: str


class Route(StrEnum):
    APPROVE = "approve"
    SECOND_LOOK = "second_look"
    ASK_BOSS = "ask_boss"
    REJECT = "reject"


class Outcome(BaseModel):
    approved: bool
    letter: str


def decide(form: Assessment, look: int = 1) -> Route:
    """Agency policy. Plain Python: the agent gathers facts, but it does not get to bend the rules."""
    if form.missing_dragons >= 2:
        return Route.REJECT
    if form.confidence < 0.6 and look < 2:
        return Route.SECOND_LOOK
    if form.fire_safety >= 7 and form.experience >= 6:
        return Route.APPROVE
    return Route.ASK_BOSS


APPLICANTS = {
    a.id: a
    for a in [
        Applicant(
            id="greta",
            name="Greta Ironhand",
            email="greta@ironhand.example",
            pitch="Forty years at the forge. I miss the heat.",
            home="Stone smithy, slate roof",
            fire_safety=9,
            experience=9,
        ),
        Applicant(
            id="milo",
            name="Milo Crumb",
            email="milo@crumbbakery.example",
            pitch="I live above a bakery. Free oven, basically.",
            home="Timber flat above a bakery",
            fire_safety=6,
            experience=4,
            home_is_unclear=True,
        ),
        Applicant(
            id="ash",
            name="Baron Ash",
            email="baron@ashmanor.example",
            pitch="The last three simply wandered off. Honestly.",
            home="Manor with a very large locked cellar",
            fire_safety=8,
            experience=7,
            missing_dragons=3,
        ),
    ]
}
