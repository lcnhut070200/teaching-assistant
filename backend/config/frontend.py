from whitenoise.middleware import WhiteNoiseMiddleware


class FrontendMiddleware(WhiteNoiseMiddleware):
    """Serve the SPA inside Django's security middleware, preserving the URL."""

    def __call__(self, request):
        if request.path_info.split("/", 2)[1] in {
            "assistant", "terms", "privacy", "licenses", "home", "classes", "students", "assessments",
            "practice", "results", "paper", "homeroom", "timetable", "utilities",
            "settings", "files", "week", "export", "goals",
        }:
            return self.serve(self.files["/"], request)
        return super().__call__(request)
