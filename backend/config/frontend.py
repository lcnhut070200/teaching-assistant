from whitenoise.middleware import WhiteNoiseMiddleware


class FrontendMiddleware(WhiteNoiseMiddleware):
    """Serve the SPA inside Django's security middleware, preserving the URL."""

    def __call__(self, request):
        if request.path_info.split("/", 2)[1] in {
            "admin", "help", "assistant", "terms", "privacy", "licenses", "home", "classes", "students", "assessments",
            "practice", "results", "homeroom", "timetable", "utilities",
            "settings", "years", "edit-classes", "files", "week", "export", "goals",
        }:
            return self.serve(self.files["/"], request)
        return super().__call__(request)
