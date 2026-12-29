# Third-party notices

This repository is distributed under the GNU Affero General Public License v3 or later. The notices below identify the principal runtime dependencies. Their copyright and license terms remain with their respective authors.

## Backend

- **Django**, **Django REST Framework**, and **django-storages** use BSD-3-Clause licenses.
- **Gunicorn**, **jmespath**, **urllib3**, **WhiteNoise**, and **python-docx** use MIT licenses.
- **PyMuPDF** is dual licensed under the GNU AGPL v3 or a commercial license from Artifex Software. This deployment uses the AGPL option. See `LICENSE` and the [official licensing page](https://pymupdf.readthedocs.io/en/latest/about.html#license).
- **lxml**, **python-dateutil**, and **sqlparse** use BSD-family licenses. **psycopg** and **psycopg-binary** use LGPL-3.0-only. **boto3**, **botocore**, **s3transfer**, and **tzdata** use Apache-2.0. **typing-extensions** uses PSF-2.0. **asgiref** uses BSD-3-Clause.

## Frontend

See the [shadcn MIT notice](frontend/SHADCN-LICENSE.md). React, React DOM, Vite, TypeScript, TanStack libraries, Base UI, Zod, Tailwind CSS utilities, Lucide, and related packages retain the licenses stated in each package's metadata and upstream repository. The lockfile records the versions used to build the application.

## Corresponding source

The corresponding source for this networked application is available in this repository. Production deployments should identify the commit from which the running image was built. Do not commit credentials, teacher documents, student data, or private fixture files.
