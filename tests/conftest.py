"""Tests use their own data folder and no artificial delays."""

import os
import tempfile

os.environ["AGENCY_DATA"] = tempfile.mkdtemp(prefix="agency-test-")
os.environ["AGENCY_PACE"] = "0.01"
os.environ["PYDANTIC_AI_NO_BANNER"] = "1"
os.environ.pop("AGENCY_MODEL", None)
